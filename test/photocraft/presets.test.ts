import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  ensurePresetFile,
  parsePresets,
  readPresetsFile,
  writePresetsFile,
} from "../../photocraft/core/presets";

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "photocraft-presets-"));
}

test("seeds only when the user file is missing", () => {
  const dir = tempDir();
  const seed = path.join(dir, "seed.json");
  fs.writeFileSync(seed, JSON.stringify([{ id: "1", name: "A" }]));
  const userData = path.join(dir, "user");
  const paths = ensurePresetFile(userData, seed);
  assert.deepEqual(readPresetsFile(paths.file), [{ id: "1", name: "A" }]);

  fs.writeFileSync(paths.file, JSON.stringify([{ id: "2", name: "B" }]));
  ensurePresetFile(userData, seed);
  assert.deepEqual(readPresetsFile(paths.file), [{ id: "2", name: "B" }]);
});

test("atomic write keeps a backup and round-trips", () => {
  const dir = tempDir();
  const file = path.join(dir, "presets", "default.json");
  writePresetsFile(file, [{ id: "1" }]);
  writePresetsFile(file, [{ id: "2" }]);
  assert.deepEqual(readPresetsFile(file), [{ id: "2" }]);
  assert.deepEqual(JSON.parse(fs.readFileSync(file + ".bak", "utf8")), [{ id: "1" }]);
});

test("invalid json is rejected without throwing", () => {
  assert.equal(parsePresets("{"), null);
  assert.deepEqual(parsePresets("[]"), []);
});
