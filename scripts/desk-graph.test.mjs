import { test } from "node:test";
import assert from "node:assert/strict";
import { begin, step, example } from "../src/graphReplay.ts";
import { resumeMode } from "../examples/agent-desk/src/graph-route.ts";
const advance = (s, ...actions) => actions.reduce(step, s);
test("the demo starts at review and preserves the draft path over restart", () => {
  const start = example();
  assert.equal(start.stage, "review");
  const paused = step(start, "restart");
  assert.equal(paused.mode, "wait");
  const approved = step(paused, "approve");
  assert.equal(approved.mode, "resume");
  const done = advance(approved, "drop", "next");
  assert.deepEqual(
    [done.stage, done.writes, done.attempts, done.mode],
    ["done", 1, 2, "continue"],
  );
  assert.equal(step(done, "next"), done);
  assert.equal(step(start, "reject").writes, 0);
});
test("ordinary read, missing policy and unshipped goods never register returns", () => {
  for (const c of ["track", "moving", "empty"]) {
    const s = advance(
      begin("graph", c),
      "next",
      "next",
      "next",
      "approve",
      "next",
    );
    assert.equal(s.stage, c === "track" ? "done" : "blocked");
    assert.equal(s.writes, 0);
  }
});
test("manual engine skips RAG and preserves approval boundary", () => {
  const manual = advance(begin("manual"), "next", "next");
  assert.equal(manual.stage, "review");
  assert.equal(step(manual, "next").writes, 0);
  assert.equal(advance(manual, "approve", "next").writes, 1);
});
test("a missing checkpoint cannot accept a resume command", () => {
  assert.throws(() => resumeMode(false, false, false, "approved"));
  assert.equal(resumeMode(true, false, false), "publish");
});
