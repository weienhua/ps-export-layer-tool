/**
 * Local HTTP panel server: serves the built UI and bridges to the PhotoCraft session.
 * Started with `node server.js` or start.cmd; opens an app window in Edge/Chrome.
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const { execFileSync, spawn } = require("child_process");
const { createService } = require("./host/service");

const ROOT = path.join(__dirname, "dist");
const PORT_START = parseInt(process.env.PC_PANEL_PORT || "43120", 10);

function chooseFolder() {
  try {
    const script = [
      "Add-Type -AssemblyName System.Windows.Forms;",
      "$f=New-Object System.Windows.Forms.FolderBrowserDialog;",
      'if($f.ShowDialog() -eq "OK"){Write-Output $f.SelectedPath}',
    ].join(" ");
    const out = execFileSync("powershell", ["-NoProfile", "-STA", "-Command", script], { encoding: "utf8", windowsHide: false }).trim();
    return out || null;
  } catch (e) {
    return null;
  }
}

const service = createService({ chooseFolder });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", function (chunk) {
      data += chunk;
      if (data.length > 10 * 1024 * 1024) { reject(new Error("request too large")); req.destroy(); }
    });
    req.on("end", function () { resolve(data); });
    req.on("error", reject);
  });
}

function safePath(urlPath) {
  let p = decodeURIComponent((urlPath || "/").split("?")[0]);
  if (p === "/") p = "/index.html";
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT)) return null;
  return file;
}

const server = http.createServer(async function (req, res) {
  try {
    if (req.method === "POST" && req.url === "/api/invoke") {
      const body = JSON.parse(await readBody(req) || "{}");
      return sendJson(res, 200, await service.invoke(body.method, body.args || []));
    }
    if (req.method === "POST" && req.url === "/api/openFile") {
      const body = JSON.parse(await readBody(req) || "{}");
      if (!body.path || !fs.existsSync(body.path)) return sendJson(res, 200, { success: false, error: "文件不存在: " + (body.path || "") });
      return sendJson(res, 200, await service.openFile(body.path));
    }
    if (req.method === "GET" && req.url === "/app-config.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
      res.end("window.__PC_DATA_DIR__ = " + JSON.stringify(service.dataDir) + ";");
      return;
    }
    if (req.method === "POST" && req.url === "/api/topmost") {
      const body = JSON.parse(await readBody(req) || "{}");
      try {
        const out = execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(__dirname, "topmost.ps1"), "-Enable", body.enabled ? "1" : "0"], { encoding: "utf8", windowsHide: true }).trim();
        const count = parseInt(out, 10) || 0;
        if (!count) return sendJson(res, 200, { success: false, error: "未找到面板窗口（请保持应用窗口打开）" });
        return sendJson(res, 200, { success: true, data: { enabled: !!body.enabled, windows: count } });
      } catch (e) {
        return sendJson(res, 200, { success: false, error: String(e && e.message ? e.message : e) });
      }
    }
    if (req.method === "GET" && req.url === "/api/status") {
      return sendJson(res, 200, await service.getStatus());
    }
    if (req.method === "GET" && req.url === "/api/presets") {
      try {
        const p = path.join(service.dataDir, "presets", "default.json");
        return sendJson(res, 200, fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : []);
      } catch (e) { return sendJson(res, 200, []); }
    }
    if (req.method === "GET") {
      const file = safePath(req.url);
      if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        res.writeHead(404); res.end("Not found"); return;
      }
      res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream" });
      fs.createReadStream(file).pipe(res);
      return;
    }
    res.writeHead(405); res.end("Method not allowed");
  } catch (e) {
    sendJson(res, 500, { success: false, error: String(e && e.message ? e.message : e) });
  }
});

function openPanel(url) {
  const candidates = [
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  ];
  for (const exe of candidates) {
    if (fs.existsSync(exe)) {
      const child = spawn(exe, ["--app=" + url, "--window-size=360,980"], { detached: true, stdio: "ignore" });
      child.unref();
      return exe;
    }
  }
  const child = spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" });
  child.unref();
  return "default browser";
}

function listen(port, attempts) {
  server.once("error", function (err) {
    if (err.code === "EADDRINUSE" && attempts > 0) {
      listen(port + 1, attempts - 1);
    } else {
      console.error("面板启动失败:", err.message);
      process.exit(1);
    }
  });
  server.listen(port, "127.0.0.1", function () {
    const url = "http://127.0.0.1:" + port + "/";
    console.log("PS 图层导出工具 - PhotoCraft 伴生面板");
    console.log("地址:", url);
    console.log("按 Ctrl+C 退出");
    if (!process.env.PC_NO_OPEN) {
      const opener = openPanel(url);
      console.log("已尝试用 " + opener + " 打开面板窗口");
    }
  });
}

listen(PORT_START, 10);

process.on("SIGINT", async function () { await service.dispose(); process.exit(0); });
process.on("SIGTERM", async function () { await service.dispose(); process.exit(0); });
