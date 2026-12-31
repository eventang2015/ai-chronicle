import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import Redis from "ioredis";
import { embedded, postgres } from "./db";
import { LocalQueue, StreamQueue } from "./queue";
import { PlatformModule, Runs, Relay, Worker } from "./platform";

async function main() {
  const external = process.argv.includes("--external");
  const { PLATFORM_PG_URL, PLATFORM_REDIS_URL } = process.env;
  if (external && (!PLATFORM_PG_URL || !PLATFORM_REDIS_URL))
    throw Error("set both exercise URLs");
  const db = external ? postgres(PLATFORM_PG_URL!) : await embedded();
  const queue = external
    ? new StreamQueue(
        new Redis(PLATFORM_REDIS_URL!, { maxRetriesPerRequest: 1 }),
        randomUUID(),
      )
    : new LocalQueue();
  try {
    if (queue instanceof StreamQueue) await queue.init();
    const app = await NestFactory.createApplicationContext(
      PlatformModule.register(db, queue),
      { logger: false, abortOnError: false },
    );
    try {
      const runs = app.get(Runs),
        relay = app.get(Relay),
        worker = app.get(Worker);
      const actor = { tenant: "A", actor: "u1" };
      await runs.submit(actor, "case-27", "T1");
      await runs.submit(actor, "case-27", "T1");
      await relay.flush();
      await queue.publish({ tenant: "A", id: "case-27" });
      console.log("deliveries", await worker.once(), await worker.once());
      const rows = await db.transaction((q) =>
        q(`SELECT r.tenant,r.id,r.rev,r.state,r.result,w.available,w.held,w.spent,l.charge
    FROM runs r JOIN wallet w USING(tenant) JOIN usage_ledger l USING(tenant,id)
    WHERE r.tenant='A' AND r.id='case-27'`),
      );
      console.table(rows);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].charge, 8);
    } finally {
      await app.close();
    }
  } finally {
    await queue.close();
    await db.close();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
