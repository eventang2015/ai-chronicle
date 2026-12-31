import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { base, defaults, replay, scenarios } from "../src/platform.ts";
const json = (k) =>
  JSON.parse(
    readFileSync(new URL("../src/" + k + ".json", import.meta.url), "utf8"),
  );
test("Completed transaction survives a new delivery after the registry switches", () => {
  const steps = replay(defaults);
  assert.deepEqual(
    steps.map((f) => f.stage),
    ["鉴权", "预占", "入队", "取证", "推理", "结算", "接管"],
  );
  const [first, last] = steps.slice(-2);
  assert.equal(first.deliveries, 1);
  assert.equal(last.deliveries, 2);
  for (const frame of [first, last])
    assert.deepEqual(
      [frame.active, frame.doc, frame.entries, frame.spent, frame.available],
      [8, "A7", 1, 8, 32],
    );
});
test("Tenant B has a separate manual for the same ticket", () => {
  const b = replay({ ...defaults, tenant: "B" });
  assert.equal(b.at(-1).doc, "B7");
  assert.match(b[3].detail, /本店售后/);
  assert.ok(!JSON.stringify(b).includes("购买凭证"));
});
test("Rechecking permission takes priority over fallback and replay", () => {
  const frames = replay({ ...defaults, revoke: true, backup: true });
  assert.ok(!frames.some((f) => ["取证", "推理"].includes(f.stage)));
  assert.equal(frames.at(-1).available, 40);
  assert.equal(frames.at(-1).doc, "—");
});
test("Insufficient budget stops before publication, even for a cheap route", () => {
  assert.equal(replay({ ...defaults, credits: 11 }).length, 2);
  assert.equal(replay({ ...defaults, credits: 12 }).at(-1).available, 4);
  for (const credits of [-1, 41, NaN, 1.5])
    assert.throws(() => replay({ ...base, credits }), RangeError);
});
test("Every snapshot conserves credits and only a successful run costs points", () => {
  assert.deepEqual(
    scenarios.map((s) => replay(s.config).at(-1).spent),
    [8, 8, 0, 10],
  );
  for (let credits = 0; credits <= 40; credits++)
    for (const tenant of ["A", "B"])
      for (let mask = 0; mask < 16; mask++) {
        const frames = replay({
          credits,
          tenant,
          backup: !!(mask & 1),
          revoke: !!(mask & 2),
          publish: !!(mask & 4),
          duplicate: !!(mask & 8),
        });
        for (const f of frames) {
          assert.equal(f.available + f.spent + f.held, credits);
          assert.ok(Math.min(f.available, f.held, f.spent) >= 0);
        }
        const f = frames.at(-1);
        assert.equal(f.deliveries, credits < 12 ? 0 : mask & 8 ? 2 : 1);
        assert.equal(f.held, 0);
        assert.equal(f.spent, credits < 12 || mask & 2 ? 0 : mask & 1 ? 10 : 8);
        assert.equal(f.entries, Number(f.spent > 0));
      }
});
test("All new platform examples have reproducible results on the 22-step route", () => {
  const samples = json("samples"),
    steps = json("paths")
      .find((p) => p.id === "platform")
      .steps.map(([id]) => id);
  const expected = {
    "platform-planes": ["waiting-relay", "not-accepted", "queued-for-dispatch"],
    "tenant-placement": [
      { cell: "shared", key: '["A",4,"T1"]' },
      { cell: "dedicated", key: '["B",2,"T1"]' },
      null,
    ],
    "agent-registry": { a: true, b: false, existing: 7, incoming: 8 },
    "release-bundle": ["deny", "recover-release", "migrate", "continue"],
    "policy-eval": [true, false, false, false],
    "tool-market": [["ticket.read@1"], []],
    "gateway-routing": ["main", "backup", "defer"],
    "knowledge-service": [["A7"], ["B7"], []],
    "run-engine": [
      { pending: ["policy"], schedules: 0 },
      { pending: [], schedules: 1 },
    ],
    "pg-claims": { batch: [2, 4], old: false, current: true, late: false },
    "outbox-relay": ["process", "duplicate", "process"],
    "redis-streams": ["wait", "ack-only", "verify-ownership"],
    "fair-scheduler": ["B1", "B1", "B1", "A2", "B2", "A3"],
    "usage-meter": [8, 10, 12],
    "budget-ledger": {
      accepted: [true, true, true, false],
      available: 20,
      held: 12,
      spent: 8,
    },
    "platform-trace": {
      total: 30000,
      slow: { name: "queue", ms: 25000 },
      share: 83,
    },
    "nest-platform": [
      { state: "succeeded", acked: false },
      { state: "duplicate", acked: true },
      1,
    ],
  };
  assert.equal(steps.length, 22);
  for (const [id, result] of Object.entries(expected)) {
    assert.ok(steps.includes(id));
    assert.deepEqual(JSON.parse(samples[id]), result);
  }
});
