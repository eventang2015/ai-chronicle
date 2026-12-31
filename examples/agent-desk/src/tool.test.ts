import { test } from "node:test";
import assert from "node:assert/strict";
import {
  after,
  allowed,
  parseChoice,
  tools,
  checkCatalog,
  results,
} from "./tool-contract";
const facts = {
  order_get: { item: "音箱" },
  shipping_get: { shipping: "delivered" as const, tracking: "x" },
};
const ok = {
  actor: "alice",
  reviewer: "ann",
  facts,
  state: "approved",
  goal: "damage" as const,
};
test("the model chooses only among outstanding reads", () => {
  assert.equal(
    parseChoice('{"tool":"shipping_get"}', ["shipping_get"]),
    "shipping_get",
  );
  for (const raw of [
    '{"tool":"return_apply"}',
    '{"tool":"order_get"}',
    '{"tool":"shipping_get","tenant":"B"}',
    "hi",
  ])
    assert.throws(() => parseChoice(raw, ["shipping_get"]));
});
test("catalog and result validation fail closed", () => {
  const list = tools.map((name) => ({
    name,
    inputSchema: {
      required: ["orderId"],
      properties: { orderId: { type: "string" } },
    },
  }));
  assert.deepEqual(checkCatalog(list), tools);
  assert.throws(() => checkCatalog(list.slice(1)));
  assert.throws(() => checkCatalog([...list, list[0]]));
  assert.throws(() => results.shipping_get.parse({ shipping: "moving" }));
  assert.throws(() => results.order_get.parse({ item: "x", reviewer: "ann" }));
});
test("two facts, goal and delivery determine the checkpoint", () => {
  assert.equal(after("damage", { order_get: facts.order_get }), "lookup");
  assert.equal(after("track", facts), "done");
  assert.equal(after("damage", facts), "review");
  assert.equal(
    after("damage", {
      ...facts,
      shipping_get: { tracking: "x", shipping: "moving" },
    }),
    "blocked",
  );
  assert.equal(
    after("damage", {
      ...facts,
      return_apply: { receipt: "id", existing: false },
    }),
    "done",
  );
});
test("only approved, eligible and independently reviewed jobs can write", () => {
  assert.deepEqual(allowed(ok), ["return_apply"]);
  for (const state of ["review", "rejected", "done", "blocked", "failed"])
    assert.deepEqual(allowed({ ...ok, state }), []);
  assert.deepEqual(allowed({ ...ok, reviewer: "alice" }), []);
  assert.deepEqual(allowed({ ...ok, goal: "track" }), []);
  assert.deepEqual(
    allowed({ ...ok, state: "lookup", facts: { order_get: facts.order_get } }),
    ["shipping_get"],
  );
});
