import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { ControlClient } from "../../photocraft/core/control-client";

async function startMockServer(token: string) {
  const server = net.createServer((socket) => {
    let buffer = "";
    let authenticated = false;
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let index: number;
      while ((index = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (!line) continue;
        const message = JSON.parse(line);
        if (message.method === "auth.challenge") {
          const serverNonce = crypto.randomBytes(32).toString("hex");
          const proof = crypto.createHmac("sha256", Buffer.from(token))
            .update("photocraft-control-v1 server\n" + message.params.clientNonce + "\n" + serverNonce)
            .digest("hex");
          socket.write(JSON.stringify({ id: message.id, ok: true, result: { serverNonce, serverProof: proof } }) + "\n");
          (socket as any).__clientNonce = message.params.clientNonce;
          (socket as any).__serverNonce = serverNonce;
        } else if (message.method === "auth") {
          const expected = crypto.createHmac("sha256", Buffer.from(token))
            .update("photocraft-control-v1 client\n" + (socket as any).__clientNonce + "\n" + (socket as any).__serverNonce)
            .digest("hex");
          if (message.params.proof !== expected) {
            socket.write(JSON.stringify({ id: message.id, ok: false, error: "authentication required" }) + "\n");
            return;
          }
          authenticated = true;
          socket.write(JSON.stringify({ id: message.id, ok: true, result: { authenticated: true } }) + "\n");
        } else if (authenticated) {
          socket.write(JSON.stringify({ id: message.id, ok: true, result: { command: message.params.command } }) + "\n");
        }
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return { server, port: typeof address === "object" && address ? address.port : 0 };
}

test("challenge auth and engine.execute round-trip", async () => {
  const token = crypto.randomBytes(32).toString("hex");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "photocraft-client-"));
  const tokenFile = path.join(dir, "control.token");
  fs.writeFileSync(tokenFile, token);
  const mock = await startMockServer(token);
  try {
    const client = new ControlClient({ port: mock.port, tokenFile, source: "agent-connection" });
    await client.connect();
    assert.equal(client.isConnected, true);
    const result = await client.exec("layer.list", { flat: true });
    assert.equal(result.command, "layer.list");
    client.close();
  } finally {
    await new Promise<void>((resolve) => mock.server.close(() => resolve()));
  }
});
