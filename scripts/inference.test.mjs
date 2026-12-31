import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { schedule, chunk, verify, route } from "../src/inference.ts";
import { experiments, labFor } from "../src/experiments.ts";

test("scheduling conserves work and respects occupied lanes", () => {
  for (let slots = 1; slots <= 3; slots++)
    for (let a = 4; a <= 12; a++) {
      for (const lengths of [
        [a, 2, 3, 1],
        [a, a, a, a],
      ]) {
        const fixed = schedule(lengths, slots, false),
          flow = schedule(lengths, slots, true);
        assert.ok(flow.rounds <= fixed.rounds);
        if (slots === 1 || lengths[0] === lengths[1])
          assert.equal(flow.rounds, fixed.rounds);
        for (const s of [fixed, flow]) {
          const next = Array(slots).fill(0);
          for (const [i, j] of s.jobs.entries()) {
            assert.ok(j.start >= next[j.lane]);
            assert.equal(j.end - j.start, lengths[i]);
            next[j.lane] = j.end;
          }
          assert.equal(Math.max(...next), s.rounds);
        }
      }
    }
  assert.deepEqual(
    [false, true].map((f) => schedule([8, 2, 3, 1], 2, f).rounds),
    [11, 8],
  );
});
test("prefill accounts for all input or reports a full queue", () => {
  for (let b = 4; b <= 20; b++)
    for (let a = 1; a <= 8; a++) {
      const blocks = chunk(b, a);
      if (b <= a) assert.deepEqual(blocks, []);
      else {
        assert.equal(
          blocks.reduce((s, n) => s + n, 0),
          19,
        );
        assert.ok(blocks.every((n) => n > 0 && n + a <= b));
      }
    }
  assert.deepEqual(chunk(12, 4), [8, 8, 3]);
});
test("greedy verification stops at the first error and emits one target token", () => {
  for (let k = 1; k <= 8; k++)
    for (let i = 1; i <= k + 1; i++) {
      const v = verify(k, i);
      assert.equal(v.emitted, i);
      assert.equal(v.accepted, i - 1);
      assert.equal(v.elapsed, 2 * k + 16);
    }
  assert.equal(verify(4, 1).elapsed - verify(4, 1).base, 14);
});
test("route threshold includes ties and can change quality in both directions", () => {
  assert.equal(route(0).cost, 40);
  assert.equal(route(100).cost, 8);
  assert.equal(route(54).passed, 7);
  assert.equal(route(55).passed, 6);
  assert.equal(route(66).passed, 7);
  for (let i = 0; i < 100; i++) assert.ok(route(i).cost >= route(i + 1).cost);
});
test("every lab links to real topics and each topic can navigate back", () => {
  assert.equal(new Set(experiments.map((e) => e.key)).size, experiments.length);
  for (const e of experiments)
    for (const id of e.ids) {
      assert.ok(
        readFileSync("src/content/" + id + ".mdx", "utf8").includes(
          'id: "' + id + '"',
        ),
        id,
      );
      assert.equal(labFor(id).href, "/lab/#" + e.key);
    }
});
