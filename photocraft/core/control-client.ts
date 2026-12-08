/**
 * PhotoCraft 桌面控制通道客户端
 *
 * 协议：127.0.0.1 上的 JSON Lines；首帧 challenge 认证；每个请求一个 JSON 行。
 * 认证逻辑参考 PhotoCraft docs/control-protocol.md 与 PR #2 的实现，重写为串行队列。
 */

import net from "node:net";
import fs from "node:fs";
import crypto from "node:crypto";
import type { ConnectionInfo } from "./types";

export class ControlError extends Error {
  readonly code: string;

  constructor(message: string, code = "CONTROL_ERROR") {
    super(message);
    this.name = "ControlError";
    this.code = code;
  }
}

interface Pending {
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

export interface ControlClientOptions {
  defaultTimeoutMs?: number;
  onClose?: (error?: Error) => void;
  onLog?: (direction: "send" | "receive" | "error", payload: any) => void;
}

export class ControlClient {
  readonly connection: ConnectionInfo;
  private socket: net.Socket | null = null;
  private buffer = "";
  private pending = new Map<string | number, Pending>();
  private seq = 0;
  private authenticated = false;
  private queue: Promise<any> = Promise.resolve();
  private closed = false;
  private options: ControlClientOptions;

  constructor(connection: ConnectionInfo, options: ControlClientOptions = {}) {
    this.connection = connection;
    this.options = options;
  }

  get isConnected(): boolean {
    return !!this.socket && !this.socket.destroyed && this.authenticated;
  }

  async connect(): Promise<void> {
    if (this.isConnected) return;
    const token = this.readToken();
    await new Promise<void>((resolve, reject) => {
      const socket = net.connect({ host: "127.0.0.1", port: this.connection.port });
      this.socket = socket;
      let settled = false;
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        try { socket.destroy(); } catch { /* ignore */ }
        reject(err);
      };

      socket.setTimeout(6000);
      socket.once("error", fail);
      socket.once("timeout", () => fail(new ControlError("连接 PhotoCraft 控制通道超时", "CONNECT_TIMEOUT")));
      socket.once("connect", () => {
        socket.setTimeout(0);
        socket.removeListener("error", fail);
        socket.on("data", (chunk) => this.onData(chunk));
        socket.on("error", (err) => this.onSocketError(err));
        socket.on("close", () => this.onSocketClose());
        this.authenticate(token)
          .then(() => {
            if (settled) return;
            settled = true;
            resolve();
          })
          .catch(fail);
      });
    });
  }

  private readToken(): string {
    const token = fs.readFileSync(this.connection.tokenFile, "utf8").trim();
    if (!/^[0-9a-f]{64}$/i.test(token)) {
      throw new ControlError("PhotoCraft 控制 token 文件格式无效", "INVALID_TOKEN");
    }
    return token.toLowerCase();
  }

  private onData(chunk: Buffer): void {
    this.buffer += chunk.toString("utf8");
    let index: number;
    while ((index = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, index).trim();
      this.buffer = this.buffer.slice(index + 1);
      if (!line) continue;
      let message: any;
      try {
        message = JSON.parse(line);
      } catch {
        continue;
      }
      const pending = this.pending.get(message.id);
      if (!pending) continue;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.ok) {
        this.options.onLog?.("receive", { id: message.id, result: message.result });
        pending.resolve(message.result);
      } else {
        const error = new ControlError(String(message.error || "PhotoCraft 请求失败"), "REMOTE_ERROR");
        this.options.onLog?.("error", { id: message.id, error: error.message });
        pending.reject(error);
      }
    }
  }

  private onSocketError(error: Error): void {
    this.authenticated = false;
    this.rejectAll(error);
    this.options.onClose?.(error);
  }

  private onSocketClose(): void {
    this.authenticated = false;
    const error = new ControlError("PhotoCraft 控制连接已关闭", "CONNECTION_CLOSED");
    this.rejectAll(error);
    this.options.onClose?.(error);
  }

  private rejectAll(error: Error): void {
    for (const [, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }

  private raw(method: string, params: any, timeoutMs: number): Promise<any> {
    if (!this.socket || this.socket.destroyed) {
      return Promise.reject(new ControlError("尚未连接 PhotoCraft 控制通道", "NOT_CONNECTED"));
    }
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        reject(new ControlError("PhotoCraft 请求超时: " + method, "TIMEOUT"));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.options.onLog?.("send", { id, method, params });
      try {
        this.socket!.write(JSON.stringify({ id, method, params: params || {} }) + "\n");
      } catch (e) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }

  private async authenticate(token: string): Promise<void> {
    const clientNonce = crypto.randomBytes(32).toString("hex");
    const challenge = await this.raw("auth.challenge", { clientNonce }, 10000);
    if (!challenge || !challenge.serverNonce || !challenge.serverProof) {
      throw new ControlError("PhotoCraft 控制通道握手失败", "AUTH_CHALLENGE");
    }
    const key = Buffer.from(token, "utf8");
    const serverMessage = "photocraft-control-v1 server\n" + clientNonce + "\n" + challenge.serverNonce;
    const expected = crypto.createHmac("sha256", key).update(serverMessage, "utf8").digest("hex");
    if (expected !== challenge.serverProof) {
      throw new ControlError("PhotoCraft 控制通道校验失败", "AUTH_PROOF");
    }
    const clientMessage = "photocraft-control-v1 client\n" + clientNonce + "\n" + challenge.serverNonce;
    const proof = crypto.createHmac("sha256", key).update(clientMessage, "utf8").digest("hex");
    await this.raw("auth", { proof }, 10000);
    this.authenticated = true;
  }

  /**
   * 串行请求：所有文档编辑都按调用顺序执行，避免并发改同一文档。
   */
  request<T = any>(method: string, params?: any, timeoutMs = this.options.defaultTimeoutMs || 65000): Promise<T> {
    const run = () => this.raw(method, params || {}, timeoutMs);
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  /**
   * 执行引擎命令
   */
  exec<T = any>(command: string, params?: any, timeoutMs?: number): Promise<T> {
    return this.request<T>("engine.execute", { command, params: params || {} }, timeoutMs);
  }

  close(): void {
    this.closed = true;
    this.authenticated = false;
    this.rejectAll(new ControlError("PhotoCraft 控制连接已关闭", "CONNECTION_CLOSED"));
    if (this.socket) {
      try { this.socket.destroy(); } catch { /* ignore */ }
      this.socket = null;
    }
  }

  get isClosed(): boolean {
    return this.closed;
  }
}
