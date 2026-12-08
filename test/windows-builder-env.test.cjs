const assert = require("node:assert/strict");
const { test } = require("node:test");
const { execFileSync } = require("node:child_process");
const path = require("node:path");

test("NSIS child inherits the build temp directory and explicit environment overrides", {
  skip: process.platform !== "win32",
}, () => {
  const preload = path.resolve(__dirname, "../scripts/electron-builder-win-env.cjs");
  const script = `
    const assert = require('node:assert/strict');
    const { WineVmManager } = require('app-builder-lib/out/vm/WineVm');
    new WineVmManager().exec(process.execPath, ['-e',
      'console.log(JSON.stringify({temp:process.env.TEMP,tmp:process.env.TMP,marker:process.env.BUILDER_ENV_TEST,compat:process.env.__COMPAT_LAYER}))'
    ], {env:{__COMPAT_LAYER:'RunAsInvoker',BUILDER_ENV_TEST:'child'}}).then(out => {
      const env = JSON.parse(out);
      assert.equal(env.temp, process.env.TEMP);
      assert.equal(env.tmp, process.env.TMP);
      assert.equal(env.marker, 'child');
      assert.equal(env.compat, 'RunAsInvoker');
    }).catch(error => {console.error(error);process.exitCode=1});
  `;
  execFileSync(process.execPath, ["--require", preload, "-e", script], {
    env: { ...process.env, TEMP: __dirname, TMP: __dirname, BUILDER_ENV_TEST: "parent" },
    stdio: "pipe",
    timeout: 15000,
  });
});

test("Windows resource editing retries transient open locks but propagates other errors", {
  skip: process.platform !== "win32",
}, async () => {
  const resources = require("app-builder-lib/out/util/resEdit");
  let calls = 0;
  let permanentError = null;
  const options = { file: "test.exe" };
  resources.editWindowsResources = async (received) => {
    assert.equal(received, options);
    calls++;
    if (permanentError) throw permanentError;
    if (calls < 3) throw Object.assign(new Error("locked"), { code: "EBUSY", syscall: "open" });
    return "edited";
  };
  require("../scripts/electron-builder-win-env.cjs");
  assert.equal(await resources.editWindowsResources(options), "edited");
  assert.equal(calls, 3);
  permanentError = Object.assign(new Error("disk full"), { code: "ENOSPC", syscall: "write" });
  await assert.rejects(resources.editWindowsResources(options), error => error === permanentError);
  assert.equal(calls, 4);
  permanentError = Object.assign(new Error("still locked"), { code: "EBUSY", syscall: "open" });
  await assert.rejects(resources.editWindowsResources(options), error => error === permanentError);
  assert.equal(calls, 8);
});
