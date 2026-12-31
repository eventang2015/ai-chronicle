import { test } from "node:test";
import assert from "node:assert/strict";
import { MemorySaver } from "@langchain/langgraph";
import { advance, compileDesk, thread, type GraphPorts } from "./desk-graph";
import { resumeMode } from "./graph-route";
const job = {
  tenant: "A",
  id: "test",
  snapshot: "v1",
  goal: "damage" as const,
};
function fixture(shipped = true, empty = false) {
  const calls: string[] = [];
  const ports: GraphPorts = {
    async read(facts) {
      calls.push("read");
      return facts.shipping_get
        ? { tool: "order_get", model: "policy", fact: { item: "音箱" } }
        : {
            tool: "shipping_get",
            model: "small",
            fact: {
              shipping: shipped ? "delivered" : "moving",
              tracking: "A-01",
            },
          };
    },
    async retrieve(snapshot) {
      calls.push("kb:" + snapshot);
      return empty ? [] : [{ ref: "returns.md#1", line: 5, body: "购买凭证" }];
    },
    async draft(manual) {
      calls.push("draft");
      return { model: "large", text: manual };
    },
    async apply() {
      calls.push("apply");
      return { receipt: "R1", existing: false };
    },
  };
  const saver = new MemorySaver();
  return { ports, calls, build: () => compileDesk(ports, saver) };
}
test("interrupt survives recompilation, approval resumes once, terminal state only republishes", async () => {
  const x = fixture();
  const pause = await advance(x.build(), job);
  assert.ok(pause.paused && pause.checkpoint);
  assert.equal((await advance(x.build(), job)).mode, "wait");
  const done = await advance(x.build(), job, "approved");
  assert.equal(done.values.facts.return_apply?.receipt, "R1");
  assert.equal((await advance(x.build(), job, "approved")).mode, "publish");
  assert.deepEqual(x.calls, ["read", "read", "kb:v1", "draft", "apply"]);
});
test("reject never calls the write tool and tenant threads differ", async () => {
  const x = fixture();
  await advance(x.build(), job);
  assert.equal(
    (await advance(x.build(), job, "rejected")).values.outcome,
    "rejected",
  );
  assert.ok(!x.calls.includes("apply"));
  assert.notEqual(
    thread(job).configurable.thread_id,
    thread({ ...job, tenant: "B" }).configurable.thread_id,
  );
  assert.throws(() => resumeMode(false, false, false, "approved"));
});
test("tracking, in-transit and evidence gaps stop before approval", async () => {
  for (const [shipped, empty, track] of [
    [true, false, true],
    [false, false, false],
    [true, true, false],
  ]) {
    const x = fixture(shipped, empty);
    const end = await advance(x.build(), {
      ...job,
      goal: track ? "track" : "damage",
    });
    assert.equal(end.values.outcome, track ? "done" : "blocked");
    assert.deepEqual(
      x.calls,
      empty ? ["read", "read", "kb:v1"] : ["read", "read"],
    );
  }
});
test("commit followed by a node error continues at apply, never replaying the draft", async () => {
  const x = fixture();
  let count = 0;
  x.ports.apply = async () => {
    if (++count === 1) throw Error("lost ack");
    return { receipt: "R1", existing: true };
  };
  await advance(x.build(), job);
  await assert.rejects(advance(x.build(), job, "approved"), /lost ack/);
  const done = await advance(x.build(), job, "approved");
  assert.equal(done.mode, "continue");
  assert.equal(done.values.facts.return_apply?.existing, true);
  assert.equal(count, 2);
  assert.equal(x.calls.filter((n) => n === "draft").length, 1);
});
