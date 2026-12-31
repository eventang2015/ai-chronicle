import { Queue, Worker } from "bullmq";
import Redis from "ioredis";
import { randomUUID } from "node:crypto";
import { within, type Database } from "./db";

export async function leased(
  client: Redis,
  key: string,
  work: () => Promise<void>,
  ms = 8000,
) {
  const owner = randomUUID();
  if ((await client.set(key, owner, "PX", ms, "NX")) !== "OK") return false;
  try {
    await work();
    return true;
  } finally {
    await client.eval(
      "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end",
      1,
      key,
      owner,
    );
  }
}
export async function reconcile(db: Database, tenant: string) {
  const [row] = await within(db, tenant, (q) =>
    q(
      `SELECT
   t.spent=coalesce((SELECT sum(points) FROM ledger WHERE tenant=t.tenant),0)
   AND t.held=12*(SELECT count(*) FROM runs WHERE tenant=t.tenant AND state IN ('queued','running')) AS balanced
   FROM tenants t WHERE t.tenant=$1`,
      [tenant],
    ),
  );
  if (!row) throw Error("tenant missing");
  return row.balanced === true;
}
export function maintenance(
  db: Database,
  connection: { host: string; password: string },
) {
  const name = "desk-audit";
  const queue = new Queue(name, {
    connection: { ...connection, maxRetriesPerRequest: 1 },
  });
  const lock = new Redis({
    ...connection,
    maxRetriesPerRequest: 1,
    commandTimeout: 2000,
  });
  const worker = new Worker(
    name,
    async (job) => {
      const tenant = job.data.tenant;
      if (!db.scopes?.includes(tenant)) throw Error("invalid tenant");
      const acquired = await leased(lock, "desk:audit:" + tenant, async () => {
        const balanced = await reconcile(db, tenant);
        console.log(JSON.stringify({ event: "reconcile", tenant, balanced }));
      });
      if (!acquired)
        console.log(JSON.stringify({ event: "audit_busy", tenant }));
    },
    { connection: { ...connection, maxRetriesPerRequest: null } },
  );
  const onError = () =>
    console.warn(JSON.stringify({ event: "scheduler_error" }));
  queue.on("error", onError);
  worker.on("error", onError);
  lock.on("error", onError);
  worker.on("failed", () =>
    console.warn(JSON.stringify({ event: "audit_failed" })),
  );
  return {
    async start() {
      for (const tenant of db.scopes ?? [])
        await queue.upsertJobScheduler(
          "balance-" + tenant,
          { every: 15000 },
          {
            name: "audit",
            data: { tenant },
            opts: { removeOnComplete: 20, removeOnFail: 20 },
          },
        );
    },
    async close() {
      await worker.close();
      await queue.close();
      lock.disconnect();
    },
  };
}
