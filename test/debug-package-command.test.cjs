const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

test("debug packaging invokes npm's JS entry and forwards flags without a shell", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "photocraft-npm-test-"));
  try {
    const cli = path.join(temp, "npm entry with spaces.cjs");
    fs.writeFileSync(cli, "console.log(JSON.stringify({args:process.argv.slice(2),debug:process.env.DEBUG_PANEL})); process.exit(7);");
    const result = spawnSync(process.execPath, [path.resolve(__dirname, "../scripts/package-photocraft-debug.js"), "--app-only"], {
      env: { ...process.env, npm_execpath: cli }, encoding: "utf8",
    });
    assert.equal(result.status, 7, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {args: ["run", "package:photocraft", "--", "--app-only"], debug: "1"});
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
