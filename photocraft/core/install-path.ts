import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";

export function normalizeExecutable(selected: string, platform = process.platform): string | null {
  let executable = selected;
  if (platform === "darwin" && /\.app\/?$/i.test(executable)) {
    executable = path.join(executable, "Contents", "MacOS", "PhotoCraft");
  }
  const name = path.basename(executable).toLowerCase();
  if (name !== (platform === "win32" ? "photocraft.exe" : "photocraft")) return null;
  try { return fs.statSync(executable).isFile() ? executable : null; } catch { return null; }
}

export function saveInstallPath(userData: string, selected: string): string {
  const executable = normalizeExecutable(selected);
  if (!executable) throw new Error("请选择有效的 PhotoCraft 程序（Windows: PhotoCraft.exe；macOS: PhotoCraft.app）");
  fs.mkdirSync(userData, { recursive: true });
  fs.writeFileSync(path.join(userData, "photocraft-install.json"), JSON.stringify({ executable }, null, 2));
  return executable;
}

export function windowsInstallCandidates(env: NodeJS.ProcessEnv, drives: string[], recorded: string[]): string[] {
  const roots = [env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, "Programs"), env.LOCALAPPDATA,
    env.ProgramFiles, env["ProgramFiles(x86)"]].filter(Boolean) as string[];
  for (const drive of drives) roots.push(drive, path.win32.join(drive, "Programs"), path.win32.join(drive, "Program Files"), path.win32.join(drive, "Program Files (x86)"));
  const result: string[] = [];
  for (const raw of recorded) {
    // DisplayIcon may be quoted and end with an icon index. Never execute it.
    const value = raw.replace(/%([^%]+)%/g, (all, key) => env[key] || all).trim().replace(/,\s*-?\d+$/, "").replace(/^"|"$/g, "");
    if (/\.exe$/i.test(value)) result.push(value);
    else result.push(path.win32.join(value, "PhotoCraft.exe"));
  }
  for (const root of roots) {
    result.push(path.win32.join(root, "PhotoCraft", "PhotoCraft.exe"), path.win32.join(root, "ArtCraft", "PhotoCraft", "PhotoCraft.exe"));
  }
  return [...new Set(result)];
}

let cached: { time: number; candidates: string[] } | null = null;
function windowsCandidates(): string[] {
  if (cached && Date.now() - cached.time < 30000) return cached.candidates;
  let recorded: string[] = [];
  let drives = [process.env.SystemDrive || "C:", "D:", "E:"];
  try {
    const script = `$ErrorActionPreference='SilentlyContinue'
$paths = @()
Get-CimInstance Win32_Process -Filter "Name='PhotoCraft.exe'" | ForEach-Object { if ($_.ExecutablePath) { $paths += $_.ExecutablePath } }
$keys = @('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*')
Get-ItemProperty $keys | Where-Object { $_.DisplayName -match 'PhotoCraft' } | ForEach-Object { if ($_.InstallLocation) { $paths += $_.InstallLocation }; if ($_.DisplayIcon) { $paths += $_.DisplayIcon } }
@('HKCU:','HKLM:') | ForEach-Object { $key = Get-Item ($_ + '\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\PhotoCraft.exe'); if ($key) { $paths += $key.GetValue('') } }
$drives = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { $_.DeviceID + '\\' })
@{paths=@($paths);drives=@($drives)} | ConvertTo-Json -Compress`;
    const output = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "[Console]::OutputEncoding=[Text.UTF8Encoding]::new();" + script],
      { encoding: "utf8", windowsHide: true, timeout: 5000, maxBuffer: 2 * 1024 * 1024 });
    const info = JSON.parse(output.replace(/^\uFEFF/, ""));
    recorded = (info.paths || []).filter((item: any) => typeof item === "string" && item);
    if (Array.isArray(info.drives) && info.drives.length) drives = info.drives;
  } catch { /* Registry/process access is optional; defaults and manual selection remain available. */ }
  const candidates = windowsInstallCandidates(process.env, drives.map(d => d.endsWith("\\") ? d : d + "\\"), recorded);
  cached = { time: Date.now(), candidates };
  return candidates;
}

export function findInstallPath(userData?: string): string | null {
  if (userData) {
    try {
      const saved = JSON.parse(fs.readFileSync(path.join(userData, "photocraft-install.json"), "utf8"));
      if (typeof saved.executable === "string") {
        const valid = normalizeExecutable(saved.executable);
        if (valid) return valid;
      }
    } catch { /* Missing or stale selection: auto-detect again. */ }
  }
  const candidates = process.platform === "win32" ? windowsCandidates() : [
    "/Applications/PhotoCraft.app/Contents/MacOS/PhotoCraft",
    path.join(os.homedir(), "Applications", "PhotoCraft.app", "Contents", "MacOS", "PhotoCraft"),
  ];
  for (const candidate of candidates) {
    const valid = normalizeExecutable(candidate);
    if (valid) return valid;
  }
  return null;
}
