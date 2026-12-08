import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { windowsInstallCandidates, normalizeExecutable, saveInstallPath, findInstallPath } from "../../photocraft/core/install-path";

test("Windows includes standalone installs, local drives and custom registry locations", () => {
  const paths = windowsInstallCandidates({LOCALAPPDATA:"C:\\Users\\测试\\AppData\\Local", ProgramFiles:"C:\\Program Files"},
    ["D:\\", "Z:\\"], ['"D:\\设计软件\\PhotoCraft\\PhotoCraft.exe",0', "Z:\\Custom\\PhotoCraft"]);
  assert.ok(paths.includes("C:\\Users\\测试\\AppData\\Local\\Programs\\PhotoCraft\\PhotoCraft.exe"));
  assert.ok(paths.includes("C:\\Program Files\\PhotoCraft\\PhotoCraft.exe"));
  assert.ok(paths.includes("D:\\PhotoCraft\\PhotoCraft.exe"));
  assert.ok(paths.includes("D:\\Program Files\\ArtCraft\\PhotoCraft\\PhotoCraft.exe"));
  assert.ok(paths.includes("D:\\设计软件\\PhotoCraft\\PhotoCraft.exe"));
  assert.ok(paths.includes("Z:\\Custom\\PhotoCraft\\PhotoCraft.exe"));
});

test("manual selection persists, wins over defaults, and rejects unrelated or missing files", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "photocraft-path-test-"));
  try {
    const exe = path.join(root, process.platform === "win32" ? "PhotoCraft.exe" : "PhotoCraft");
    fs.writeFileSync(exe, "fixture");
    assert.equal(saveInstallPath(root, exe), exe);
    assert.equal(findInstallPath(root), exe);
    assert.throws(() => saveInstallPath(root, path.join(root, "missing.exe")));
    assert.equal(findInstallPath(root), exe); // failed selection preserves the previous path
    fs.rmSync(exe);
    assert.equal(normalizeExecutable(exe), null);
    const app = path.join(root, "PhotoCraft.app");
    fs.mkdirSync(path.join(app,"Contents","MacOS"),{recursive:true});
    const macExe = path.join(app,"Contents","MacOS","PhotoCraft");
    fs.writeFileSync(macExe,"fixture");
    assert.equal(normalizeExecutable(app,"darwin"),macExe);
  } finally { fs.rmSync(root,{recursive:true,force:true}); }
});
