import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  benchmark,
  questions,
  retrieve,
  visible,
  evaluate,
  modes,
  cosine,
} from "../src/knowledge.ts";
const query = (i, c) => retrieve(questions[i], c);
test("both required policies survive reranking without consulting the gold IDs", () => {
  const q = questions[0];
  const result = query(0);
  assert.deepEqual(
    result.quotes.map((x) => x.doc),
    ["A", "B"],
  );
  assert.deepEqual(result, retrieve({ ...q, gold: [] }));
  assert.deepEqual(
    query(0, { rerank: false }).context.map((x) => x.doc),
    ["A", "E"],
  );
  assert.equal(query(0, { rerank: false, k: 3 }).quotes.length, 2);
  assert.equal(query(0, { depth: 1, k: 5 }).quotes.length, 0);
  assert.equal(benchmark({ rerank: false }).mrr, 1);
  assert.equal(benchmark({ rerank: false }).recall, 0.9);
  assert.equal(benchmark({ rerank: false }).candidate, 1);
  assert.equal(benchmark({ depth: 1 }).candidate, 0.9);
});
test("lexical and dense routes have complementary failures", () => {
  assert.equal(query(1, { mode: "lexical" }).ranked.length, 0);
  assert.equal(query(2, { mode: "dense" }).ranked.length, 0);
  assert.equal(query(2).quotes[0].doc, "G");
  assert.equal(cosine([0, 0], [0, 1]), 0);
  for (const mode of ["dense", "lexical"])
    assert.equal(benchmark({ mode }).recall, 0.8);
});
test("scope and effective date filter every branch before ranking", () => {
  const q = questions[3];
  assert.equal(query(3).quotes[0].doc, "C");
  const current = retrieve({ ...q, day: "2025-03-01" });
  assert.equal(current.quotes[0].doc, "A");
  assert.ok(current.fused.every((x) => x.doc !== "C"));
  assert.ok(query(4).ranked.length === 0);
  assert.equal(query(5).quotes[0].doc, "H");
  assert.ok(query(6).ranked.length > 0);
  assert.ok(query(6).quotes.length === 0);
  assert.equal(benchmark().rejected, 2);
});
test("a partial amount is not a complete citation", () => {
  assert.equal(query(3, { split: true, size: 14 }).quotes.length, 0);
  assert.equal(query(3, { split: true, size: 22 }).quotes.length, 1);
  assert.throws(() => query(0, { size: 0 }));
  assert.equal(benchmark().complete, 5);
});
test("all selectable strategies bound the context and respect visibility and evidence", () => {
  let cases = 0;
  for (const mode of modes)
    for (const rerank of [false, true])
      for (let depth = 1; depth <= 8; depth++)
        for (let k = 1; k <= 5; k++)
          for (let i = 7; i <= 24; i++)
            for (const q of questions) {
              const r = retrieve(q, {
                mode,
                rerank,
                depth,
                k,
                split: i !== 7,
                size: i === 7 ? 14 : i,
              });
              const m = evaluate(q, r);
              assert.ok(r.context.length <= k && r.fused.length <= 2 * depth);
              assert.equal(
                new Set(r.ranked.map((x) => x.id)).size,
                r.ranked.length,
              );
              const allowed = visible(q).map((x) => x.id);
              for (const x of r.fused) {
                assert.ok(allowed.includes(x.doc));
                assert.ok(x.rrf > 0 && Number.isFinite(x.quality));
                assert.ok(x.l <= depth && x.r <= depth);
                if (mode === "lexical") assert.equal(x.r, 0);
                if (mode === "dense") assert.equal(x.l, 0);
              }
              assert.ok(r.quotes.every((x) => r.context.includes(x)));
              if (q.gold.length) {
                assert.ok(
                  m.candidate >= m.final && m.final >= 0 && m.candidate <= 1,
                );
                assert.equal(m.passed, m.final === 1);
              } else {
                assert.equal(m.rr, null);
                assert.equal(m.final, null);
                assert.equal(r.quotes.length, 0);
              }
              cases++;
            }
  assert.equal(cases, 30240);
});
test("ten tutorial examples return their stated outcomes", () => {
  const examples = JSON.parse(readFileSync("src/samples.json", "utf8"));
  const sample = (id) => JSON.parse(examples[id]);
  assert.equal(sample("docling")[1].review, true);
  assert.equal(sample("chunking")[0][1][0], "b");
  assert.deepEqual(sample("index-release"), [
    "wait",
    "published",
    "stale",
    7,
    8,
  ]);
  assert.equal(sample("vector-db").annRecall, 0.5);
  assert.deepEqual(sample("bm25"), [1.451, 0.752, 0]);
  assert.deepEqual(sample("rrf"), ["B", "A", "C"]);
  assert.deepEqual(sample("hyde").citations, ["超额住宿须事前审批"]);
  assert.deepEqual(sample("mmr"), [
    ["A", "B"],
    ["A", "C"],
  ]);
  assert.deepEqual(sample("alce"), ["supported", "conflict", "missing"]);
  assert.deepEqual(sample("ragas"), {
    recall: 0.75,
    mrr: 0.75,
    complete: 0.5,
    refusal: 1,
  });
});
