import { GraphWorker } from "./graph-worker";
import { Knowledge } from "./retrieval";
import { startTools } from "./tool-worker";
import { Inference } from "./inference";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { INestApplicationContext } from "@nestjs/common";
import { DeskModule, pump } from "./app";
import { AccessTokens } from "./access";
import { validation } from "./api";
import { postgres, within } from "./db";
import { RedisBus, LocalBus } from "./transport";
import { maintenance } from "./schedule";
import { accessLog } from "./monitor";
function need(name: string) {
  const value = process.env[name];
  if (!value) throw Error("Missing " + name);
  return value;
}
async function main() {
  const mode = need("DESK_MODE");
  if (mode !== "api" && mode !== "worker") throw Error("invalid mode");
  const verifier = new AccessTokens(
    Buffer.from(need("DESK_PUBLIC"), "base64").toString(),
  );
  const connection = {
    host: "redis",
    password: mode === "worker" ? need("DESK_REDIS") : "",
  };
  const tenants = ["A", "B"];
  const db = postgres("db", need("DESK_APP"), tenants);
  const bus =
    mode === "worker"
      ? new RedisBus(connection.host, connection.password)
      : new LocalBus();
  let app: INestApplicationContext | undefined,
    scheduler: ReturnType<typeof maintenance> | undefined;
  let stop = async () => {},
    closing = false;
  async function close() {
    if (closing) return;
    closing = true;
    await stop();
    await scheduler?.close();
    await bus.close();
    await app?.close();
    await db.close();
  }
  try {
    for (const tenant of tenants) {
      const rows = await within(db, tenant, (q) =>
        q(`SELECT tenant FROM tenants WHERE current_user='desk_app'
   AND (SELECT bool_and(row_security_active(tab)) FROM unnest(ARRAY['tenants','members','runs','events','ledger','outbox','tickets','releases']) AS x(tab))`),
      );
      if (rows.length !== 1 || rows[0].tenant !== tenant)
        throw Error("RLS check failed");
    }
    if (process.env.DESK_RAG === "1") {
      for (const tenant of tenants) {
        const v = await within(db, tenant, (q) =>
          q(
            "SELECT 1 FROM kb_versions WHERE active AND row_security_active('kb_versions') AND row_security_active('kb_chunks')",
          ),
        );
        if (v.length !== 1) throw Error("index missing or RLS inactive");
      }
    }
    if (process.env.DESK_TOOLS === "1") {
      if (need("DESK_INFERENCE") !== "gateway") throw Error("gateway required");
      if (mode === "worker") need("DESK_TOOL");
      await within(db, "A", async (q) => {
        if (
          !(
            await q(
              "SELECT 1 WHERE row_security_active('shop_orders') AND row_security_active('tool_flows') AND row_security_active('return_requests')",
            )
          ).length
        )
          throw Error("tool scope unavailable");
      });
    }
    if (
      process.env.DESK_GRAPH === "1" &&
      (need("DESK_TOOLS") !== "1" || need("DESK_RAG") !== "1")
    )
      throw Error("graph dependencies disabled");
    const root = DeskModule.register(db, bus, verifier);
    const opts = { logger: false as const, abortOnError: false };
    if (mode === "worker") {
      app = await NestFactory.createApplicationContext(root, opts);
      let stopGraph = async () => {};
      if (process.env.DESK_GRAPH === "1") {
        const runner = new GraphWorker(
          db,
          app.get(Inference),
          app.get(Knowledge),
          need("DESK_GRAPH_PASSWORD"),
        );
        try {
          await runner.setup();
        } catch (e) {
          await runner.close();
          throw e;
        }
        stopGraph = runner.start();
      }
      scheduler = maintenance(db, connection);
      await scheduler.start();
      const stopBus = pump(app, bus);
      const stopTools =
        process.env.DESK_TOOLS === "1"
          ? startTools(db, app.get(Inference))
          : async () => {};
      stop = async () => {
        await Promise.all([stopBus(), stopTools(), stopGraph()]);
      };
    } else {
      const http = await NestFactory.create(root, opts);
      app = http;
      http.use(accessLog);
      http.useGlobalPipes(validation());
      await http.listen(3030, "0.0.0.0");
    }
    console.log(JSON.stringify({ event: "ready", mode }));
    process.once("SIGTERM", close);
    process.once("SIGINT", close);
  } catch (e) {
    await close();
    throw e;
  }
}
main().catch((e) => {
  console.error(
    JSON.stringify({ event: "boot_failed", code: e.code ?? e.name }),
  );
  process.exitCode = 1;
});
