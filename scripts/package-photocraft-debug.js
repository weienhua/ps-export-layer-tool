#!/usr/bin/env node
/**
 * 打一个带「调试模式」开关的 PhotoCraft 面板测试包。
 * 设置 DEBUG_PANEL=1 后 webpack 的 __DEBUG__ 为 true；其余打包流程与正式包一致。
 */
const { spawnSync } = require("node:child_process");

// npm.cmd cannot be executed with spawnSync without a shell on Windows.
// npm supplies its JS entry point to lifecycle scripts; execute it with Node.
const npmCli = process.env.npm_execpath;
if (!npmCli) {
  console.error("[photocraft] 请通过 npm run package:photocraft:debug 运行");
  process.exit(1);
}
const result = spawnSync(process.execPath, [npmCli, "run", "package:photocraft", "--", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, DEBUG_PANEL: "1" },
});
if (result.error) {
  console.error("[photocraft] 调试包构建失败:", result.error.message);
  process.exit(1);
}
process.exit(result.status == null ? 1 : result.status);
