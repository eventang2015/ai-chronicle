import { useState } from "react";
import { RotateCcw, ChevronDown } from "lucide-react";
import {
  defaults,
  modes,
  questions,
  retrieve,
  benchmark,
  type Config,
} from "../knowledge";
import "../styles/knowledge.css";

const pct = (n: number | null) =>
  n === null ? "不适用" : Math.round(n * 100) + "%";
const modesCN = { hybrid: "混合检索", lexical: "BM25", dense: "概念向量" };
export function Knowledge() {
  const [index, setIndex] = useState(0);
  const [c, change] = useState<Config>(defaults);
  const q = questions[index];
  const r = retrieve(q, c);
  const suite = benchmark(c);
  const score = suite.rows[index];
  const adjust = (patch: Partial<Config>) => change({ ...c, ...patch });
  function slider(
    key: "k" | "depth" | "size",
    label: string,
    min: number,
    max: number,
  ) {
    return (
      <label className="kb-range">
        <span>
          {label}
          <b>{c[key]}</b>
        </span>
        <input
          aria-label={label}
          type="range"
          min={min}
          max={max}
          value={c[key]}
          onChange={(e) => adjust({ [key]: Number(e.target.value) })}
        />
      </label>
    );
  }
  return (
    <section className="kb-lab">
      <div className="kb-tabs" aria-label="选择问题" role="group">
        {questions.map((x, i) => (
          <button
            key={x.name}
            aria-pressed={index === i}
            onClick={() => setIndex(i)}
          >
            {x.name}
          </button>
        ))}
      </div>
      <div className="kb-query">
        <h2>{q.query}</h2>
        <span>
          {q.role === "staff" ? "普通员工" : "财务人员"}　/　{q.day}
        </span>
      </div>
      <div className="kb-desk">
        <div className="kb-controls">
          <div className="kb-between">
            <strong>检索策略</strong>
            <button onClick={() => change(defaults)}>
              <RotateCcw size={14} />
              恢复默认
            </button>
          </div>
          <div className="kb-modes">
            {modes.map((mode) => (
              <button
                key={mode}
                aria-pressed={c.mode === mode}
                onClick={() => adjust({ mode })}
              >
                {modesCN[mode]}
              </button>
            ))}
          </div>
          {slider("depth", "每路召回深度 N", 1, 8)}
          {slider("k", "上下文条数 K", 1, 5)}
          <label className="kb-check">
            <input
              type="checkbox"
              checked={c.rerank}
              onChange={() => adjust({ rerank: !c.rerank })}
            />
            规则重排
          </label>
          <label className="kb-check">
            <input
              type="checkbox"
              checked={c.split}
              onChange={() => adjust({ split: !c.split })}
            />
            改用固定字数切块
          </label>
          {c.split && slider("size", "每块字符数", 8, 24)}
          <small>
            {c.split
              ? "标题与正文连在一起，从头等长切分，不重叠。"
              : "按完整条款切分，保留标题与正文。"}
            切换问题时保留策略。
          </small>
          <a href="#guide">查看实验步骤 ↓</a>
        </div>
        <div className="kb-result">
          <div className="kb-flow">
            {[
              ["可见条款", r.allowed + "/" + r.total],
              ["索引块", r.blocks],
              ["合并候选", r.fused.length],
              ["送入上下文", r.context.length],
            ].map(([name, n]) => (
              <div key={name}>
                <span>{name}</span>
                <b>{n}</b>
              </div>
            ))}
          </div>
          <div className="kb-quotes" role="status">
            <div className="kb-between">
              <strong>{r.quotes.length ? "原文依据" : "暂不作答"}</strong>
              <span>
                {score.final === null
                  ? "无标准证据"
                  : "证据覆盖 " + pct(score.final)}
              </span>
            </div>
            {r.quotes.length ? (
              r.quotes.map((x) => (
                <p key={x.id}>
                  <b>[{x.id}]</b> {x.text} <small>{x.page}</small>
                </p>
              ))
            ) : (
              <p>
                {!q.gold.length
                  ? "当前范围内没有足够依据。不能从相似条款推断答案。"
                  : score.candidate !== 1
                    ? "候选缺少完整证据。检查分块边界、检索方式和每路深度。"
                    : "候选齐全，但上下文没有保留全部条件。试试重排或增加 K。"}
              </p>
            )}
          </div>
          <div className="kb-between kb-caption">
            <b>候选排名</b>
            <small>展开查看得分与出处 ↓</small>
          </div>
          {r.ranked.length === 0 && <p>两路合计没有有效命中。</p>}
          <div className="kb-ranking">
            {r.ranked.map((x, i) => (
              <details key={index + "-" + x.id + "-" + c.size + "-" + c.split}>
                <summary>
                  <b>{i + 1}</b>
                  <span>
                    {x.id}　{x.text}
                  </span>
                  <small>{i < c.k ? "入选" : "截断"}</small>
                  <ChevronDown size={15} />
                </summary>
                <div>
                  <p>
                    {x.page} · 片段 {x.id}
                  </p>
                  <p>
                    BM25{" "}
                    {x.l
                      ? "第 " + x.l + " 名 (" + x.lexical.toFixed(3) + ")"
                      : "未入榜"}
                    {" · 向量 "}
                    {x.r
                      ? "第 " + x.r + " 名 (" + x.dense.toFixed(3) + ")"
                      : "未入榜"}
                  </p>
                  <p>
                    融合排名 {r.fused.indexOf(x) + 1}　RRF {x.rrf.toFixed(5)}
                    {" · "}
                    {c.rerank ? "规则分 " + x.quality.toFixed(3) : "未重排"}
                  </p>
                </div>
              </details>
            ))}
          </div>
        </div>
      </div>
      <div className="kb-suite">
        <div className="kb-between">
          <h2>整组回归</h2>
          <span>同一策略 · 全部 7 题</span>
        </div>
        <div className="kb-stats" aria-live="polite">
          {[
            ["候选召回率", pct(suite.candidate)],
            ["Recall@" + c.k, pct(suite.recall)],
            ["MRR@" + c.k, suite.mrr.toFixed(2)],
            ["证据齐全", suite.complete + "/" + suite.answerable],
            ["正确拒答", suite.rejected + "/" + suite.absent],
          ].map(([label, v]) => (
            <div key={label}>
              <span>{label}</span>
              <b>{v}</b>
            </div>
          ))}
        </div>
        <p>
          前四项只统计 5
          道可答题。点击下方题目可回到上方排查。未找到证据的可答题计零分。
        </p>
        <div className="kb-tests">
          {suite.rows.map((x, i) => (
            <button
              key={i}
              onClick={() => {
                setIndex(i);
                document
                  .querySelector(".kb-tabs")
                  ?.scrollIntoView({ block: "start" });
              }}
            >
              <b>{x.passed ? "✓" : "×"}</b>
              {questions[i].name}
              <span>{x.final === null ? "拒答" : pct(x.final)}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
