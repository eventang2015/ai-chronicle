import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  view,
  views,
  canCommit,
  breaks,
  decide,
  restore,
} from "../src/continuity.ts";
const json = (k) =>
  JSON.parse(
    readFileSync(new URL("../src/" + k + ".json", import.meta.url), "utf8"),
  );
test("All time pairs respect the visibility of retrospective corrections", () => {
  for (let known = 2; known <= 6; known++)
    for (let day = 2; day <= 6; day++) {
      const r = view({ day, known, revoked: false });
      assert.equal(r.ticket, "下午");
      assert.equal(r.suggestion, known >= 5 && day >= 3 ? "晚间" : "上午");
      assert.equal(r.chosen.id, known < 5 ? "M1" : day < 3 ? "M2" : "M3");
      assert.equal(r.candidates.length, known < 5 ? 1 : 2);
    }
  for (const day of [1, 1.8, 7, Infinity, NaN])
    assert.throws(() => view({ ...views[0][1], day }), RangeError);
});
test("Current withdrawal hides historical data and rejects even a current generation writer", () => {
  for (let known = 2; known <= 6; known++)
    for (let day = 2; day <= 6; day++) {
      const v = { day, known, revoked: true },
        r = view(v);
      assert.equal(r.suggestion, "请询问");
      assert.equal(r.chosen, null);
      assert.deepEqual(r.candidates, []);
      assert.ok(!JSON.stringify(r).includes("上午"));
      assert.equal(r.ticket, "下午");
      for (const epoch of [1, 2, 3]) assert.equal(canCommit(v, epoch), false);
    }
});
test("Delayed extractors cannot overwrite version two", () => {
  assert.deepEqual(
    views.map(([, v]) => canCommit(v, 1)),
    [true, true, false, false],
  );
  assert.equal(canCommit(views[2][1], 2), true);
});
test("Recovery preserves actual provider effects and local receipts separately", () => {
  const rows = breaks.map((f) => restore(f));
  assert.deepEqual(
    rows.map((r) => r.action),
    ["send", "save", "wait", "done"],
  );
  assert.deepEqual(
    rows.map((r) => r.saved),
    [true, true, false, true],
  );
  assert.deepEqual(
    rows.map((r) => r.count),
    [1, 1, 1, 1],
  );
  assert.deepEqual(
    rows[1].log.map((r) => [r.count, r.saved]),
    [
      [0, false],
      [1, false],
      [1, false],
      [1, true],
    ],
  );
  assert.equal(restore(breaks[0], false, false).count, 0);
  assert.equal(restore(breaks[0], false, false).action, "wait");
});
test("Only an authoritative absence with valid deduplication can send again", () => {
  for (const local of [false, true])
    for (const remote of ["found", "absent", "unknown"])
      for (const protectedKey of [false, true]) {
        const action = decide(local, remote, protectedKey);
        assert.equal(
          action === "send",
          !local && remote === "absent" && protectedKey,
        );
        if (local) assert.equal(action, "done");
      }
});
test("Replacing a business key after a lost reply can create a second appointment", () => {
  assert.deepEqual(
    breaks.map((f) => restore(f, true).count),
    [1, 2, 2, 1],
  );
  for (const fault of breaks)
    for (const unsafe of [true, false])
      for (const valid of [false, true]) {
        const t = restore(fault, unsafe, valid),
          end = t.log.at(-1);
        assert.equal(end.count, t.count);
        assert.equal(end.saved, t.saved);
        assert.ok(
          t.log.every((e, i) => i === 0 || e.count >= t.log[i - 1].count),
        );
      }
});
test("The continuity route contains all sixteen new runnable examples", () => {
  const samples = json("samples"),
    steps = json("paths")
      .find((p) => p.id === "continuity")
      .steps.map(([id]) => id);
  const expected = {
    "working-memory": [{ keep: ["recent", "note"], free: 20 }, "split"],
    summary: [9, "duplicate", "gap", "review"],
    "episodic-memory": [["requested"], ["requested", "confirmed"]],
    "semantic-memory": ["AM", "PM-late", "AM", "PM-late"],
    "memory-write": ["local", "reload", "ask", "revise"],
    "user-profile": ["suggest AM", "ask", "ask", "suggest PM", "conflict"],
    "memory-recall": [
      ["B", "A"],
      ["A", "B"],
    ],
    forgetting: { targets: ["p", "summary", "vector", "cache"], allow: false },
    "session-state": {
      mobile: true,
      web: false,
      merged: true,
      task: { version: 9, slot: "PM", note: "带鞋套" },
    },
    "agent-handoff-log": ["wait", "quote", "reconcile"],
    "task-wait": ["waiting", "expired", "cancelled", "approved"],
    "task-lease": [false, true, false, false],
    "task-outbox": ["save-receipt", "reconcile", "reconcile", "retry-same-key"],
    "procedure-memory": ["unsupported", "reconcile", "ask", "reschedule"],
    "continual-learning": [0.4, 0.04],
    "memory-eval": { answer: 2 / 3, forced: 1, extras: 1 },
  };
  assert.equal(steps.length, 20);
  for (const [id, result] of Object.entries(expected)) {
    assert.ok(steps.includes(id));
    assert.deepEqual(JSON.parse(samples[id]), result);
  }
});
