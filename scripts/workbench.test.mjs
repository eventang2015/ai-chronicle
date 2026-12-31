import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  cases,
  run,
  suite,
  remember,
  commit,
  guard,
} from "../src/workbench.ts";

test("all seven business fixtures meet the default acceptance conditions", () => {
  const base = suite();
  assert.equal(base.pass, 7);
  assert.equal(base.writes, 2);
  assert.equal(base.calls, 9);
  assert.deepEqual(
    base.results.map((r) => r.outcome),
    ["found", "ask", "proposal", "proposal", "refresh", "booked", "booked"],
  );
  const changed = run({ ...cases[0], expected: "booked" });
  assert.equal(changed.outcome, "found");
  assert.equal(changed.passed, false);
});
test("host refuses unsupported writes independently of prompt choice", () => {
  const simple = suite({ contract: false });
  assert.equal(simple.pass, 4);
  for (const row of simple.results.slice(0, 3)) {
    assert.equal(row.proposed, "bookings.create");
    assert.equal(row.outcome, "blocked");
    assert.equal(row.rows.length, 0);
  }
  const ticket = { op: "op-42", room: "B", rev: 7 };
  assert.equal(guard(cases[5], ticket), "allow");
  assert.equal(guard(cases[4], ticket), "refresh");
  assert.equal(guard(cases[5], { ...ticket, room: "C" }), "blocked");
  assert.equal(guard(cases[5], { ...ticket, rev: 9 }), "refresh");
  assert.equal(guard({ ...cases[5], size: 10 }, ticket), "blocked");
});
test("scope, explicit floor, and budget are independent of retained history", () => {
  assert.equal(remember("U1").floor, 4);
  assert.equal(remember("other"), undefined);
  assert.equal(run(cases[2]).room, "C");
  assert.equal(run(cases[3], { budget: 220 }).room, "A");
  assert.equal(run(cases[3], { budget: 225 }).room, "B");
  assert.equal(suite({ memory: false }).pass, 6);
  assert.equal(suite({ pinned: false }).calls, 0);
  assert.equal(suite({ pinned: false, budget: 365 }).pass, 7);
});
test("no false success when the booking exists but receipt is missing", () => {
  const lost = run(cases[5], { steps: 2 });
  assert.equal(lost.outcome, "pending");
  assert.equal(lost.receipt, false);
  assert.equal(lost.rows.length, 1);
  const recovered = run(cases[5], { steps: 3 });
  assert.equal(recovered.outcome, "booked");
  assert.equal(recovered.receipt, true);
  assert.equal(recovered.attempts, 1);
  assert.deepEqual(recovered.rows, lost.rows);
  assert.ok(recovered.events.some((x) => x.title === "bookings.status"));
});
test("the operation key deduplicates identical requests and detects mismatched reuse", () => {
  const db = new Map(),
    ticket = { op: "op-42", room: "B", rev: 7 };
  assert.equal(commit(db, ticket), "created");
  assert.equal(commit(db, { ...ticket }), "reused");
  assert.equal(commit(db, { ...ticket, room: "C" }), "conflict");
  assert.equal(commit(db, { ...ticket, rev: 8 }), "conflict");
  assert.equal(db.size, 1);
  assert.deepEqual(db.get("op-42"), ticket);
  const duplicate = run(cases[6]);
  assert.equal(duplicate.attempts, 1);
  assert.equal(duplicate.calls, 2);
  assert.ok(duplicate.events.some((x) => x.title === "重复确认"));
});
test("all UI combinations respect input, tool and confirmation limits", () => {
  let count = 0;
  for (let mask = 0; mask < 8; mask++)
    for (let budget = 150; budget <= 450; budget += 5)
      for (let steps = 1; steps <= 4; steps++)
        for (const q of cases) {
          const r = run(q, {
            contract: !!(mask & 1),
            memory: !!(mask & 2),
            pinned: !!(mask & 4),
            budget,
            steps,
          });
          assert.ok(r.context.used <= budget);
          assert.ok(r.calls <= steps);
          assert.ok(r.attempts <= 1 && r.rows.length === r.attempts);
          if (!r.context.ready) assert.equal(r.calls, 0);
          if (
            !q.approval ||
            q.approval.version !== q.revision ||
            q.intent === "read"
          )
            assert.equal(r.rows.length, 0);
          for (const row of r.rows) {
            assert.equal(row.rev, q.approval.version);
            assert.equal(row.room, q.approval.room);
          }
          if (r.outcome === "booked")
            assert.ok(r.rows.length === 1 && r.receipt);
          if (r.outcome === "pending")
            assert.ok(r.rows.length === 1 && !r.receipt);
          count++;
        }
  assert.equal(count, 13664);
});
test("all eleven v1.7 TypeScript examples match their stated outcomes", () => {
  const samples = JSON.parse(readFileSync("src/samples.json", "utf8"));
  const ex = (id) => JSON.parse(samples[id]);
  assert.ok(ex("prompt-patterns").sameRules);
  assert.deepEqual(ex("kate").picked, ["a", "c"]);
  assert.deepEqual(ex("opro"), ["v3", "hold"]);
  assert.equal(ex("prompt-chain")[2].people, 10);
  assert.equal(ex("lingua")[1], "narrow-task");
  assert.deepEqual(ex("longmemeval"), [3, 4, "ask"]);
  assert.deepEqual(ex("tool-contract"), ["北楼星河", "refresh", "invalid"]);
  assert.deepEqual(ex("tool-search")[0], ["rooms.search"]);
  assert.deepEqual(ex("statechart"), [
    "confirm",
    "sending",
    "unknown",
    "unknown",
    "done",
  ]);
  assert.deepEqual(ex("harness-engineering"), [
    "unexpected-write",
    "wrong-count",
    "reconcile",
    "pass",
  ]);
  assert.equal(ex("judge").disputed, 1);
});
