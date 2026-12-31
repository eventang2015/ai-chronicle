// Run only against the isolated exercise database with both pollers stopped.
import "reflect-metadata";
import assert from "node:assert/strict";
import { postgres, within } from "./db";
import { Store } from "./runs";
import { Flows } from "./flows";
import { claim, finish } from "./tool-worker";
import { callStep, StepError } from "./tool-client";
import { Inference } from "./inference";
async function main() {
  const tenant = "B",
    actor = { tenant, actor: "bob" },
    reviewer = { tenant, actor: "ben" };
  const id = "recover-" + Date.now(),
    model = new Inference(true);
  const db = postgres("db", process.env.DESK_APP!, [tenant]);
  const flows = new Flows(new Store(db));
  try {
    const pending = await within(db, tenant, (q) =>
      q("SELECT 1 FROM tool_flows WHERE state IN ('lookup','approved')"),
    );
    assert.equal(pending.length, 0, "finish other jobs first");
    await flows.start(actor, id, "O100", "damage");
    async function take() {
      const f = await claim(db, tenant);
      assert.equal(f?.id, id);
      return f;
    }
    for (let i = 0; i < 2; i++) {
      const f = await take();
      if (i === 0) {
        // A stale local copy cannot turn an unapproved database row into permission.
        const stale = {
          ...f,
          state: "approved",
          reviewer: "ben",
          facts: {
            order_get: { item: "保温杯" },
            shipping_get: {
              shipping: "delivered" as const,
              tracking: "B-3366",
            },
          },
        };
        await assert.rejects(
          callStep(stale, model),
          (e: unknown) => e instanceof StepError && e.stage === "tool",
        );
        console.log("MCP server refused unapproved write");
      }
      assert.ok(await finish(db, f, await callStep(f, model)));
    }
    const view = await flows.view(reviewer, id);
    assert.equal(view.state, "review");
    await flows.decide(reviewer, id, Number(view.rev), "approved");
    const first = await take();
    const lost = await callStep(first, model);
    assert.equal(lost.tool, "return_apply");
    // Deliberately skip finish and advance the lease deadline, as if the worker died.
    await within(db, tenant, (q) =>
      q(
        "UPDATE tool_flows SET due=now() WHERE tenant=$1 AND id=$2 AND lease=$3",
        [tenant, id, first.lease],
      ),
    );
    const next = await take();
    assert.equal(await finish(db, first, lost), false);
    const replay = await callStep(next, model);
    assert.deepEqual(replay.fact, { ...lost.fact, existing: true });
    assert.ok(await finish(db, next, replay));
    assert.equal((await flows.view(actor, id)).state, "done");
    const rows = await within(db, tenant, (q) =>
      q(
        "SELECT receipt FROM return_requests WHERE tenant=$1 AND order_id='O100'",
        [tenant],
      ),
    );
    assert.equal(rows.length, 1);
    console.log(
      "stale finish refused, receipt reused, rows",
      rows.length,
      "attempt",
      next.attempts,
      JSON.stringify(replay.fact),
    );
  } finally {
    await db.close();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
