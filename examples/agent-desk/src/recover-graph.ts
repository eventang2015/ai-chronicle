// Only in the dedicated exercise stack with both background pollers stopped.
import "reflect-metadata";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { postgres, within } from "./db";
import { Store } from "./runs";
import { Flows } from "./flows";
import { GraphWorker } from "./graph-worker";
import { Knowledge } from "./retrieval";
import { Inference } from "./inference";
async function run() {
  const tenant = "B",
    id = "graph-recover-" + Date.now(),
    agent = { tenant, actor: "bob" },
    reviewer = { tenant, actor: "ben" };
  const db = postgres("db", process.env.DESK_APP!, [tenant]);
  const api = new Flows(new Store(db));
  async function once(drop = false) {
    const runner = new GraphWorker(
      db,
      new Inference(true),
      new Knowledge(db, true),
      process.env.DESK_GRAPH_PASSWORD!,
    );
    try {
      await runner.setup();
      return await runner.once(
        tenant,
        drop
          ? {
              afterWrite: () => {
                throw Error("lost confirmation");
              },
            }
          : {},
      );
    } finally {
      await runner.close();
    }
  }
  const receipts = () =>
    within(db, tenant, (q) =>
      q(
        "SELECT receipt FROM return_requests WHERE tenant=$1 AND order_id='O100'",
        [tenant],
      ),
    );
  try {
    const pending = await within(db, tenant, (q) =>
      q("SELECT 1 FROM tool_flows WHERE graph_pending"),
    );
    assert.equal(pending.length, 0, "finish pending graph tasks first");
    await api.start(agent, id, "O100", "damage", "graph");
    assert.equal(await once(), "review");
    const pause = await api.view(reviewer, id);
    await api.decide(reviewer, id, Number(pause.rev), "approved");
    assert.equal(await once(true), "retry");
    const rows = await receipts();
    assert.equal(rows.length, 1);
    assert.equal((await api.view(agent, id)).graph_pending, true);
    await wait(2300);
    assert.equal(await once(), "done");
    const end = await api.view(agent, id);
    const detail = end.graph_detail as {
      mode: string;
      events: { node: string }[];
    };
    assert.equal(detail.mode, "continue");
    assert.equal(detail.events.filter((e) => e.node === "compose").length, 1);
    assert.deepEqual((end.facts as Record<string, unknown>).return_apply, {
      ...rows[0],
      existing: true,
    });
    assert.deepEqual(await receipts(), rows);
    console.log(
      "lost acknowledgement recovered, receipt unchanged, rows=1, mode=continue",
      detail.events.map((e) => e.node),
    );
  } finally {
    await db.close();
  }
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
