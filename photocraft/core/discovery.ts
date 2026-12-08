/**
 * PhotoCraft 运行状态与连接发现
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { execFileSync } from "node:child_process";
import type { ConnectionInfo } from "./types";

const PHOTOCRAFT_APP = "PhotoCraft";

export function configDir(): string {
  if (process.env.PHOTOCRAFT_CONFIG_DIR) return process.env.PHOTOCRAFT_CONFIG_DIR;
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "Photocraft");
  }
  if (process.platform === "win32") {
    return path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Photocraft");
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "photocraft");
}

export function defaultAgentDir(): string {
  return path.join(os.homedir(), "Documents", "ArtCraft", "Agents", "PhotoCraft");
}

export function isPidAlive(pid?: number | null): boolean {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e: any) {
    return e && e.code === "EPERM";
  }
}

/**
 * 读取 PhotoCraft 发布的 agent-connection.json
 */
export function readPublishedConnection(): ConnectionInfo | null {
  const file = path.join(configDir(), "agent-connection.json");
  try {
    const info = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!info || info.version !== 1) return null;
    if (!info.port || !info.tokenFile) return null;
    if (info.pid && !isPidAlive(info.pid)) return null;
    if (!fs.existsSync(info.tokenFile)) return null;
    return {
      port: Number(info.port),
      tokenFile: String(info.tokenFile),
      source: "agent-connection",
      app: info.app ? String(info.app) : undefined,
      pid: info.pid ? Number(info.pid) : undefined,
    };
  } catch {
    return null;
  }
}

export function readSavedConnection(settingsFile: string): ConnectionInfo | null {
  try {
    const info = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
    if (!info || !info.port || !info.tokenFile) return null;
    if (!fs.existsSync(info.tokenFile)) return null;
    return {
      port: Number(info.port),
      tokenFile: String(info.tokenFile),
      source: info.launchedByPanel ? "panel-launch" : "saved",
      pid: info.pid ? Number(info.pid) : undefined,
    };
  } catch {
    return null;
  }
}

export function writeSavedConnection(settingsFile: string, info: ConnectionInfo): void {
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  fs.writeFileSync(settingsFile, JSON.stringify({
    port: info.port,
    tokenFile: info.tokenFile,
    pid: info.pid,
    launchedByPanel: info.source === "panel-launch",
  }, null, 2), "utf8");
}

/**
 * 进程是否在运行。拿不到进程列表时返回 null（未知），不要误报“未运行”。
 */
export function isPhotoCraftRunning(): boolean | null {
  try {
    if (process.platform === "darwin") {
      const out = execFileSync("pgrep", ["-x", PHOTOCRAFT_APP], { encoding: "utf8", timeout: 3000 }).trim();
      return out.length > 0;
    }
    if (process.platform === "win32") {
      const out = execFileSync("tasklist", ["/FI", "IMAGENAME eq PhotoCraft.exe", "/NH"], {
        encoding: "utf8",
        timeout: 5000,
        windowsHide: true,
      });
      return /PhotoCraft\.exe/i.test(out);
    }
    const out = execFileSync("pgrep", ["-x", "PhotoCraft"], { encoding: "utf8", timeout: 3000 }).trim();
    return out.length > 0;
  } catch (e: any) {
    // pgrep 无匹配返回 1；其他错误视为未知
    if (e && e.status === 1) return false;
    return null;
  }
}

export function findInstallPath(): string | null {
  const candidates: string[] = [];
  if (process.platform === "darwin") {
    candidates.push(
      "/Applications/PhotoCraft.app/Contents/MacOS/PhotoCraft",
      path.join(os.homedir(), "Applications", "PhotoCraft.app", "Contents", "MacOS", "PhotoCraft")
    );
  } else if (process.platform === "win32") {
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    const programFiles = process.env.ProgramFiles || "C:\\Program Files";
    candidates.push(
      path.join(local, "Programs", "ArtCraft", "PhotoCraft", "PhotoCraft.exe"),
      path.join(local, "Programs", "ArtCraft", "PhotoCraft", "photocraft.exe"),
      path.join(programFiles, "ArtCraft", "PhotoCraft", "PhotoCraft.exe"),
      path.join(programFiles, "ArtCraft", "PhotoCraft", "photocraft.exe")
    );
  }
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch { /* ignore */ }
  }
  return null;
}

/**
 * 读取 config.toml 的 integrations.connectAgents，用于解释“运行中但未受控”。
 */
export function readAgentsEnabled(): boolean | null {
  try {
    const text = fs.readFileSync(path.join(configDir(), "config.toml"), "utf8");
    const section = text.split(/^\s*\[/m).find((chunk) => chunk.startsWith("integrations]"));
    if (!section) return null;
    const match = section.match(/connectAgents\s*=\s*(true|false)/);
    return match ? match[1] === "true" : null;
  } catch {
    return null;
  }
}

export function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

export function ensureUserDataDirs(userData: string): {
  controlTokenFile: string;
  settingsFile: string;
  presetDir: string;
  presetFile: string;
  stagingRoot: string;
} {
  const presetDir = path.join(userData, "presets");
  fs.mkdirSync(presetDir, { recursive: true });
  const stagingRoot = path.join(userData, "staging");
  fs.mkdirSync(stagingRoot, { recursive: true });
  return {
    controlTokenFile: path.join(userData, "photocraft-control.token"),
    settingsFile: path.join(userData, "photocraft-connection.json"),
    presetDir,
    presetFile: path.join(presetDir, "default.json"),
    stagingRoot,
  };
}
