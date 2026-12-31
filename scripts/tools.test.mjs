import { test } from "node:test";
import assert from "node:assert/strict";
import { after } from "../examples/agent-desk/src/tool-state.ts";
import { answer, plans, select, estimate } from "../examples/model-ports.ts";
test("replay shares the actual checkpoint function with the worker", () => {
  const facts = { order_get: { item: "音箱" } };
  assert.equal(after("damage", facts), "lookup");
  facts.shipping_get = { tracking: "A-5566", shipping: "delivered" };
  assert.equal(after("track", facts), "done");
  assert.equal(after("damage", facts), "review");
  facts.return_apply = { receipt: "demo", existing: true };
  assert.equal(after("damage", facts), "done");
});
const calls = [];
function adapter(name) {
  return {
    embed: {
      space: "zh-v1",
      async embed(inputs, kind) {
        calls.push([name, "embed", inputs, kind]);
        return [[0.1, 0.2]];
      },
    },
    rerank: {
      calibration: "logits-v1",
      async rank(question, docs) {
        calls.push([name, "rerank", question, docs]);
        return [
          { index: 1, score: 2 },
          { index: 0, score: -5 },
        ];
      },
    },
    generate: {
      async generate(input) {
        calls.push([name, "generate", input]);
        return "draft";
      },
    },
  };
}
const adapters = { local: adapter("local"), managed: adapter("managed") };
const index = { space: "zh-v1", search: async () => ["无关材料", "破损照片"] };
const policy = { calibration: "logits-v1", floor: -2 };
test("offline probes compare what reaches each service", async () => {
  for (const plan of Object.values(plans)) {
    calls.length = 0;
    assert.equal(
      await answer(select(plan, adapters), index, policy, "需什么"),
      "draft",
    );
    assert.deepEqual(calls, [
      [plan.embed, "embed", ["需什么"], "query"],
      [plan.rerank, "rerank", "需什么", ["无关材料", "破损照片"]],
      [
        plan.generate,
        "generate",
        { question: "需什么", evidence: ["破损照片"] },
      ],
    ]);
  }
});
test("model migration stops before egress if the index or score policy is stale", async () => {
  calls.length = 0;
  const stack = select(plans.cloud, adapters);
  await assert.rejects(
    answer(stack, { ...index, space: "other" }, policy, "query"),
    /reindex/,
  );
  await assert.rejects(
    answer(stack, index, { ...policy, calibration: "other" }, "query"),
    /recalibrate/,
  );
  assert.deepEqual(calls, []);
  assert.equal(
    await answer(stack, index, { ...policy, floor: 3 }, "query"),
    null,
  );
  assert.equal(calls.length, 2);
});
test("per-query and one-off charges are separate", () => {
  assert.equal(estimate(plans.local).perQuery, 0);
  assert.equal(estimate(plans.hybrid).perQuery.toFixed(6), "0.001480");
  assert.equal(estimate(plans.cloud).perQuery.toFixed(6), "0.002095");
  assert.equal(estimate(plans.cloud).indexing.toFixed(6), "0.000600");
});
