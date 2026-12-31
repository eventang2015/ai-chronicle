import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as calc from "../src/principles.ts";
import { demos } from "../src/demos.ts";
import { stages } from "../src/stages.ts";
import * as labs from "../src/lessons/play.ts";
import { list } from "./course.mjs";
const records = JSON.parse(readFileSync("src/records.json", "utf8"));
test("46 节课都能回到时间线，实验有差异且数值有限", () => {
  assert.equal(new Set(list.map((t) => t.slug)).size, 46);
  assert.equal(new Set(list.map((t) => t.fn)).size, 46);
  assert.deepEqual(
    ["3.7", "3.8", "3.9", "4.0"].map(
      (v) => list.filter((t) => t.version === v).length,
    ),
    [14, 12, 10, 10],
  );
  for (const l of list) {
    assert.ok(
      l.links.every((id) => records.some((d) => d.id === id)),
      l.slug,
    );
    assert.ok(
      l.answer &&
        l.question &&
        l.how &&
        l.example &&
        l.task &&
        l.story &&
        l.lead &&
        new URL(l.ref).protocol === "https:",
    );
    const outputs = l.buttons.map((_, i) => {
      const out = labs[l.fn](i);
      assert.ok(
        out[0] &&
          Object.keys(out[1]).length &&
          Object.values(out[1]).every(Number.isFinite),
      );
      return JSON.stringify(out);
    });
    assert.equal(new Set(outputs).size, l.buttons.length, l.slug);
  }
});
test("梯度、采样归一化、向量边界和 KV 估算", () => {
  assert.equal(labs.learning(1)[1]["第 1 步"], 0);
  for (const fn of [labs.softmax, labs.sampling, labs.attention, labs.qkv]) {
    for (let i = 0; i < (fn === labs.sampling ? 4 : 3); i++)
      assert.ok(
        Math.abs(Object.values(fn(i)[1]).reduce((a, b) => a + b) - 100) < 1e-6,
      );
  }
  assert.deepEqual(labs.softmax(0)[1], labs.softmax(1)[1]);
  assert.deepEqual(labs.qkv(0)[1], labs.qkv(1)[1]);
  assert.equal(labs.cache(1)[1]["总计 MiB"], 96);
  assert.equal(labs.cosine(3)[1].有效向量对, 0);
});
test("只给有根据的结论，权限与重试有界", () => {
  assert.equal(labs.miniRag(1)[0], "没有足够依据，转人工");
  assert.equal(labs.calling(1)[1].实际调用, 0);
  assert.equal(labs.miniHarness(2)[1].执行次数, 2);
  assert.equal(labs.agentReview(1)[1].实际申请, 1);
  assert.equal(labs.failures(1)[1].额外生成, 0);
  assert.equal(labs.systemsReview(0)[1].实耗, 356);
  assert.match(labs.roadmap(0)[0], /失败/);
});

const routes = JSON.parse(readFileSync("src/paths.json", "utf8"));
test("主线和自测不漏链接，避免凭长度和位置猜对答案", () => {
  assert.equal(stages.length, 8);
  for (const stage of stages) {
    assert(routes.some((r) => r.id === stage.extra));
    assert(stage.lessons.every((slug) => list.some((l) => l.slug === slug)));
  }
  for (const r of routes) assert.equal(new Set(r.options).size, 3);
  for (let i = 0; i < 3; i++)
    assert(routes.filter((r) => r.correct === i).length <= routes.length / 2);
  for (const sign of [1, -1])
    assert(
      routes.filter((r) =>
        r.options.every(
          (v, i) =>
            i === r.correct ||
            sign * (r.options[r.correct].length - v.length) > 0,
        ),
      ).length <=
        routes.length / 2,
    );
});
test("六个原理实验逐档计算，验证权重、距离、缓存和一步更新", () => {
  assert.equal(demos.length, 6);
  for (const d of demos) {
    assert(
      records.some((r) => r.id === d.topic) &&
        list.some((l) => l.slug === d.lesson),
    );
    for (let x = d.min; x <= d.max; x += d.step) {
      assert.doesNotMatch(JSON.stringify(calc[d.id](x)), /null/);
    }
  }
  assert(calc.attention(3).weights[1] < calc.attention(1).weights[1]);
  assert.deepEqual(calc.qkv(1).weights, calc.qkv(10).weights);
  assert(Math.abs(calc.qkv(2).output - 2) < 1e-9);
  assert(Math.abs(calc.embedding(90).cosine) < 1e-9);
  assert.equal(calc.cache(8192).MiB, 1024);
  assert.equal(calc.learning(0.25).after, 0);
  assert(calc.learning(0.75).after > 2);
  assert.equal(calc.hnsw(2).distance, 1);
  assert.equal(calc.hnsw(4).distance, 0);
});
