import { test } from "node:test";
import assert from "node:assert/strict";
import { replay } from "../src/usageReplay.ts";
test("本地预览与输出单价", () => {
  const x = replay("normal", 3097);
  assert.equal(x.charged, 356);
  assert.deepEqual(
    x.rows.map((r) => r.cost),
    [12500, 176000, 302000],
  );
  assert.equal(x.nanos, 490500);
  assert.equal(replay("normal", 3097, 21).nanos, 496500);
});
test("按阶段检查余额，未发起的阶段不计费", () => {
  assert.equal(replay("low", 511).charged, 0);
  assert.equal(replay("low", 512).charged, 25);
  assert.equal(replay("normal", 3096).blocked, true);
  assert.equal(replay("normal", 3097).blocked, false);
});
test("失败保留额度，首片前降级需要再次申请，流中断不拼接", () => {
  assert.equal(replay("fallback", 4340).blocked, true);
  const x = replay("fallback", 4341);
  assert.equal(x.reserved, 2048);
  assert.equal(x.charged, 356);
  assert.equal(x.remaining, 1937);
  const cut = replay("cut", 6000);
  assert.equal(cut.rows.length, 3);
  assert.equal(cut.reserved, 2048);
  assert.equal(cut.nanos, 188500);
});
