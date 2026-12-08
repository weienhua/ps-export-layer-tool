/**
 * 导出暂存：PhotoCraft 只能写 automation write root，
 * 这里先在 root/jobs/<jobId> 下生成，成功后再移动到用户选择的目录。
 */

import fs from "node:fs";
import path from "node:path";

export class Staging {
  readonly root: string;
  readonly jobDir: string;
  private counter = 0;

  constructor(root: string) {
    this.root = path.resolve(root);
    const jobId = "job_" + Date.now() + "_" + Math.random().toString(16).slice(2, 8);
    this.jobDir = path.join(this.root, "jobs", jobId);
    fs.mkdirSync(this.jobDir, { recursive: true });
  }

  file(name: string): string {
    this.counter += 1;
    const safe = path.basename(String(name || "image"));
    return path.join(this.jobDir, this.counter + "_" + safe);
  }

  /**
   * 把暂存文件移动到输出目录；沿用 CEP 的覆盖语义。
   */
  commit(outputDir: string): { files: string[]; skipped: number } {
    fs.mkdirSync(outputDir, { recursive: true });
    const files: string[] = [];
    let skipped = 0;
    for (const entry of fs.readdirSync(this.jobDir)) {
      const source = path.join(this.jobDir, entry);
      if (!fs.statSync(source).isFile()) continue;
      // 去掉序号前缀，保留引擎生成的文件名
      const targetName = entry.replace(/^\d+_/, "");
      const target = path.join(outputDir, targetName);
      try {
        if (fs.existsSync(target)) fs.rmSync(target, { force: true });
        try {
          fs.renameSync(source, target);
        } catch (e: any) {
          if (e && e.code === "EXDEV") {
            fs.copyFileSync(source, target);
            fs.rmSync(source, { force: true });
          } else {
            throw e;
          }
        }
        files.push(target);
      } catch (e) {
        skipped += 1;
      }
    }
    this.cleanup();
    return { files, skipped };
  }

  cleanup(): void {
    try {
      fs.rmSync(this.jobDir, { recursive: true, force: true });
    } catch { /* ignore */ }
  }
}
