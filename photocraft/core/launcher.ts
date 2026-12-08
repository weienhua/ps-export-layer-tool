/**
 * 由面板启动一个受控 PhotoCraft 实例
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { ControlClient } from "./control-client";
import { findFreePort, findInstallPath } from "./discovery";
import type { ConnectionInfo } from "./types";

export interface LaunchOptions {
  userData: string;
  stagingRoot: string;
  timeoutMs?: number;
}

export interface LaunchResult {
  connection: ConnectionInfo;
  client: ControlClient;
  pid?: number;
}

function writeToken(file: string): void {
  const token = crypto.randomBytes(32).toString("hex");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, token + "\n", { encoding: "utf8", mode: 0o600 });
  try { fs.chmodSync(file, 0o600); } catch { /* ignore */ }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function launchControlledPhotoCraft(options: LaunchOptions): Promise<LaunchResult> {
  const executable = findInstallPath(options.userData);
  if (!executable) {
    throw new Error("未找到 PhotoCraft 安装路径，请先安装 PhotoCraft");
  }
  fs.mkdirSync(options.stagingRoot, { recursive: true });
  const port = await findFreePort();
  const tokenFile = path.join(options.userData, "photocraft-control.token");
  writeToken(tokenFile);

  const logFile = path.join(options.userData, "photocraft-launch.log");
  const logFd = (() => {
    try {
      return fs.openSync(logFile, "a");
    } catch {
      return "ignore" as const;
    }
  })();

  const args = [
    "--control", String(port),
    "--control-token-file", tokenFile,
    "--automation-read-root", options.stagingRoot,
    "--automation-write-root", options.stagingRoot,
  ];

  const child = spawn(executable, args, {
    detached: true,
    stdio: ["ignore", logFd === "ignore" ? "ignore" : logFd, logFd === "ignore" ? "ignore" : logFd],
    windowsHide: false,
  });
  child.unref();
  if (logFd !== "ignore") {
    try { fs.closeSync(logFd); } catch { /* ignore */ }
  }

  const connection: ConnectionInfo = {
    port,
    tokenFile,
    source: "panel-launch",
    pid: child.pid,
  };

  const deadline = Date.now() + (options.timeoutMs || 25000);
  let lastError: Error | null = null;
  while (Date.now() < deadline) {
    await sleep(400);
    const client = new ControlClient(connection);
    try {
      await client.connect();
      return { connection, client, pid: child.pid };
    } catch (e) {
      lastError = e instanceof Error ? e : new Error(String(e));
      client.close();
    }
    if (child.exitCode != null) {
      throw new Error("PhotoCraft 启动后立即退出，请查看 " + logFile);
    }
  }
  throw new Error("启动 PhotoCraft 后连接超时" + (lastError ? "：" + lastError.message : ""));
}
