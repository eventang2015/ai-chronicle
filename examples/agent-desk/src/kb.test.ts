import { test } from "node:test";
import assert from "node:assert/strict";
import { parse, terms } from "./documents";
import { validateVector, unpack } from "./encoders";
import { fuse } from "./retrieval";
import { assemble } from "./context";
import { measure } from "./measures";
test("Markdown headings and paragraph provenance survive CRLF, fences stay out of evidence", () => {
  const parts = parse(
    "foo.md",
    "\uFEFF# 店铺\r\n## 保修\r\n条件\r\n凭证\r\n~~~js\r\n忽略\r\n~~~\r\n## 退款\r\n材料",
  );
  assert.deepEqual(
    parts.map((c) => [c.ref, c.section, c.line_no, c.body]),
    [
      ["foo.md#1", "店铺 / 保修", 3, "条件 凭证"],
      ["foo.md#2", "店铺 / 退款", 9, "材料"],
    ],
  );
  assert.throws(() => parse("a.md", "~~~\nunfinished"));
  assert.equal(parse("a.txt", "# 普通行")[0].body, "# 普通行");
});
test("overlap advances without splitting surrogate pairs or dropping the tail", () => {
  const x = "甲乙丙丁戊己庚😀壬癸子丑寅卯辰巳午未申酉";
  const parts = parse("demo.txt", x, 8, 2);
  assert.equal(parts[0].body, "甲乙丙丁戊己庚😀");
  assert.equal(
    parts
      .map((p, i) =>
        Array.from(p.body)
          .slice(i ? 2 : 0)
          .join(""),
      )
      .join(""),
    x,
  );
  assert.throws(() => parse("a.txt", "x", 8, 5));
});
test("terms preserve exact normalized service codes", () =>
  assert.deepEqual(terms("漏发配件 RT-417 rt-417"), [
    "漏发",
    "发配",
    "配件",
    "rt417",
  ]));
test("reject wrong dimensionality and malformed rerank output", () => {
  for (const xs of [[], Array(512).fill(0), Array(512).fill(NaN)])
    assert.throws(() => validateVector(xs));
  assert.equal(validateVector(Array(512).fill(1)).length, 512);
  const x = { index: 0, relevance_score: 0.8 };
  assert.throws(() => unpack([x, x], 2));
  assert.throws(() => unpack([], 1));
  assert.equal(unpack([{ ...x, index: 1 }, x], 2).get(0), 0.8);
});
test("fusion rewards shared candidates and maps by ref", () => {
  const [a, b, c] = parse("x.txt", "甲\n\n乙\n\n丙");
  const list = fuse([a, b], [c, b]);
  assert.equal(list[0].ref, b.ref);
  assert.equal(list.length, 3);
});
test("packing preserves full evidence and excludes weak, duplicate and overflowing passages", () => {
  const rows = [
    { body: "甲", score: 3 },
    { body: "甲", score: 2 },
    { body: "丙", score: 1.2 },
    { body: "丁", score: -1 },
  ];
  assert.equal(assemble(rows, "问").context, "甲\n丙");
  assert.equal(assemble(rows, "问", 2).context, "甲");
  assert.equal(assemble([{ body: "x", score: -3 }], "问").context, "");
});
test("both identifiers must be covered even with a wide score gap", () => {
  const rows = [
    { body: "RT-417 未入库", score: 0.78 },
    { body: "RT-471 补凭证", score: -1.54 },
  ];
  assert.equal(assemble(rows, "RT-417 和 RT-471").evidence.length, 2);
  assert.equal(assemble(rows, "RT-417 和 RT-471", 10).evidence.length, 0);
  assert.equal(assemble(rows, "RT-417 和 RT-999").context, "");
  assert.equal(assemble(rows, "RT-417 和 RT-471", 220, 0).context, "");
});
test("set recall distinguishes partial coverage from first hit", () => {
  assert.deepEqual(measure(["x", "b", "b"], ["a", "b"], 3), {
    recall: 0.5,
    mrr: 0.5,
    hit: 1,
  });
  assert.throws(() => measure([], [], 3));
});
