import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assemble } from "../examples/agent-desk/src/context.ts";
const data = JSON.parse(
  readFileSync(new URL("../src/kbCases.json", import.meta.url), "utf8"),
);
function run(i, budget = 220, floor = -2) {
  const { rows, question } = data[i];
  return assemble(rows, question, budget, floor);
}
test("captured ranks agree with reciprocal rank fusion and cross-encoder order", () => {
  assert.equal(data.length, 8);
  for (const { rows } of data)
    for (const [i, r] of rows.entries()) {
      assert.ok(i === 0 || r.score <= rows[i - 1].score);
      assert.equal(
        r.rrf,
        [r.semantic, r.lexical].reduce((s, n) => (n ? s + 1 / (60 + n) : s), 0),
      );
    }
});
test("the same subject resolves to the correct store", () => {
  assert.equal(data[0].question, data[1].question);
  assert.match(run(0).context, /购买凭证/);
  assert.match(run(1).context, /收货标签/);
  assert.match(run(5).context, /EXPIRE/);
  assert.equal(run(6).context, "");
});
test("both identifiers or abstain under either cutoff", () => {
  assert.deepEqual(
    run(4).evidence.map((x) => x.ref),
    ["service.txt#1", "service.txt#2"],
  );
  assert.equal(run(4, 220, -1).context, "");
  assert.equal(run(4, 45).context, "");
  assert.equal(run(7).evidence.length, 2);
  assert.equal(run(7, 220, -1).evidence.length, 1);
});
