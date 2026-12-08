/**
 * 预设文件：userData 持久化、原子写、备份、CEP 导入路径探测
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface PresetPaths {
  dir: string;
  file: string;
}

export function ensurePresetFile(userData: string, seedPath: string | null): PresetPaths {
  const dir = path.join(userData, "presets");
  const file = path.join(dir, "default.json");
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(file) && seedPath && fs.existsSync(seedPath)) {
    try { fs.copyFileSync(seedPath, file); } catch { /* ignore */ }
  }
  return { dir, file };
}

export function parsePresets(text: string): any[] | null {
  try {
    const data = JSON.parse(text);
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

export function readPresetsFile(file: string): any[] | null {
  try {
    const text = fs.readFileSync(file, "utf8");
    return parsePresets(text);
  } catch {
    return null;
  }
}

export function writePresetsFile(file: string, data: any[]): void {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const text = JSON.stringify(data, null, 2);
  const temp = file + ".tmp";
  const backup = file + ".bak";
  try {
    if (fs.existsSync(file)) fs.copyFileSync(file, backup);
  } catch { /* ignore */ }
  fs.writeFileSync(temp, text, "utf8");
  try {
    fs.renameSync(temp, file);
  } catch (e) {
    // Windows 上目标存在时 rename 可能失败
    try { fs.rmSync(file, { force: true }); } catch { /* ignore */ }
    fs.renameSync(temp, file);
  }
}

function cepExtensionsDir(): string {
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "Adobe", "CEP", "extensions");
  }
  if (process.platform === "win32") {
    return path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Adobe", "CEP", "extensions");
  }
  return "";
}

export function findCepPresetPath(): string | null {
  const dir = cepExtensionsDir();
  if (!dir) return null;
  const candidates = [
    path.join(dir, "com.ps.export.layer.tool", "dist", "lib", "presets", "default.json"),
    path.join(dir, "com.ps.export.layer.tool", "dist", "lib", "presets", "user.json"),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch { /* ignore */ }
  }
  return null;
}
