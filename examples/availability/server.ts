import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { base, forecast } from "../../src/availability.ts";

export function createProbeService() {
  let draining = false;
  const server = createServer((req, res) => {
    if (req.url === "/live" || req.url === "/startup") {
      res.end("ok");
      return;
    }
    if (draining) {
      res.writeHead(503, { Connection: "close" });
      res.end("draining");
      return;
    }
    if (req.url === "/ready") {
      res.end("ready");
      return;
    }
    if (req.url !== "/plan") {
      res.writeHead(404);
      res.end();
      return;
    }
    // Simulated in-flight work admitted before shutdown.
    setTimeout(() => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(forecast(base)));
    }, 500);
  });
  function drain() {
    if (draining) return;
    draining = true;
    // Reject late arrivals briefly, then stop listening. Bound the total wait.
    const deadline = setTimeout(() => server.closeAllConnections(), 20000);
    deadline.unref();
    setTimeout(() => server.close(() => clearTimeout(deadline)), 1500);
  }
  return { server, drain };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { server, drain } = createProbeService();
  process.once("SIGTERM", drain);
  process.once("SIGINT", drain);
  server.listen(8080, process.env.LISTEN_HOST ?? "127.0.0.1", () =>
    console.log("probe service on 8080"),
  );
}
