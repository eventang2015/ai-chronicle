import { once } from "node:events";
import assert from "node:assert/strict";
import { createProbeService } from "./server.ts";
const { server, drain } = createProbeService();
server.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const origin = "http://127.0.0.1:" + server.address().port;
  async function check(path, status) {
    const response = await fetch(origin + path);
    assert.equal(response.status, status);
    return response.text();
  }
  for (const path of ["/startup", "/ready", "/live"]) await check(path, 200);
  const admitted = once(server, "request");
  const result = check("/plan", 200);
  await admitted;
  const closed = once(server, "close");
  drain();
  await check("/ready", 503);
  await check("/plan", 503);
  await check("/live", 200);
  assert.equal(JSON.parse(await result).drain, 1000);
  await closed;
  console.log(
    "Probe checks passed, in-flight plan completed, late request rejected, server closed.",
  );
} finally {
  server.close();
  server.closeAllConnections();
}
