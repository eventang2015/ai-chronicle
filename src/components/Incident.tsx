import { useState } from "react";
import { RotateCcw, ArrowRight } from "lucide-react";
import {
  defaults,
  scenarios,
  simulate,
  labels,
  type Config,
  type Scenario,
  type RequestLog,
} from "../resilience";
import "../styles/resilience.css";

const id = (n: number) => "R" + String(n).padStart(2, "0");
function Trace({ row, limit }: { row: RequestLog; limit: number }) {
  return (
    <div className="trace15">
      <div className="trace15-title">
        <strong>
          {id(row.id)} · {labels[row.result]}
        </strong>
        <span>
          到达 {row.arrival} ms　 /　耗时 {row.duration} ms
        </span>
      </div>
      <ol>
        {row.spans.map((span, i) => (
          <li key={i}>
            <div>
              <b>{span.label}</b>
              <small>
                {span.start} – {span.end} ms
              </small>
            </div>
            <div className="track15">
              <i
                style={{
                  left: (100 * span.start) / limit + "%",
                  width: (100 * (span.end - span.start)) / limit + "%",
                }}
              />
            </div>
            <p>{span.why}</p>
          </li>
        ))}
      </ol>
      <small>
        以这条请求的到达时刻为零点。短竖线表示即时决策，横轴上限为 {limit} ms。
      </small>
    </div>
  );
}
export function Incident() {
  const [scene, change] = useState<Scenario>("outage");
  const [c, update] = useState<Config>({ ...defaults });
  const [index, select] = useState(3);
  const { rows, metrics: m } = simulate(scene, c);
  const base = simulate(scene).metrics;
  const current = scenarios.find((s) => s[0] === scene)!;
  function range(
    key: "rate" | "slots" | "deadline",
    title: string,
    min: number,
    max: number,
    step = 1,
  ) {
    return (
      <label className="range15">
        <span>
          {title}
          <b>{c[key]}</b>
        </span>
        <input
          aria-label={title}
          type="range"
          min={min}
          max={max}
          step={step}
          value={c[key]}
          onChange={(e) => update({ ...c, [key]: Number(e.target.value) })}
        />
      </label>
    );
  }
  function toggle(key: "breaker" | "backup" | "degrade", title: string) {
    return (
      <label className="toggle15">
        <input
          type="checkbox"
          checked={c[key]}
          onChange={() => update({ ...c, [key]: !c[key] })}
        />
        {title}
      </label>
    );
  }
  const fullDelta = m.full - base.full;
  const delta = m.usable - base.usable;
  const extra = m.attempts - base.attempts;
  return (
    <section className="incident">
      <div className="cases15" role="group" aria-label="注入故障">
        {scenarios.map(([k, name], i) => (
          <button
            key={k}
            aria-pressed={k === scene}
            onClick={() => {
              change(k);
              select(
                k === "stream" || k === "slow" ? 1 : k === "burst" ? 4 : 3,
              );
            }}
          >
            <small>0{i + 1}</small>
            {name}
          </button>
        ))}
      </div>
      <p className="brief15">{current[2]}</p>
      <div className="console15">
        <div className="panel15">
          <div className="controls15">
            <b>网关策略</b>
            <button onClick={() => update({ ...defaults })}>
              <RotateCcw size={14} />
              恢复默认
            </button>
          </div>
          {range("rate", "每秒额度 / 桶容量", 1, 8)}
          {range("slots", "主模型并发上限", 1, 5)}
          {range("deadline", "总预算（ms）", 800, 2400, 100)}
          <div className="switch15">
            {toggle("breaker", "故障熔断")}
            {toggle("backup", "备用模型")}
            {toggle("degrade", "原文降级")}
          </div>
          <p>12 条只读问答，最多追加 4 次上游尝试。切换故障会保留当前配置。</p>
        </div>
        <div className="output15">
          <dl aria-live="polite">
            {[
              ["完整回答", m.full + "/12"],
              ["最低可用", m.usable + "/12"],
              ["上游调用", m.attempts + " 次"],
              ["P95 耗时", m.p95 + " ms"],
            ].map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="result15">
            <b>逐请求结果</b>
            <span>点击编号，查看这次决策 ↓</span>
          </div>
          <div className="requests15">
            {rows.map((r, i) => (
              <button
                key={r.id}
                aria-pressed={i === index}
                onClick={() => select(i)}
                className={"path15-" + r.result}
              >
                <b>{id(r.id)}</b>
                <span>{labels[r.result]}</span>
              </button>
            ))}
          </div>
          <p className="comparison15">
            相对本场景的默认策略，
            {fullDelta !== 0 &&
              "完整回答" +
                (fullDelta > 0 ? "增加 " : "减少 ") +
                Math.abs(fullDelta) +
                " 条，"}
            可用请求
            {delta === 0
              ? "数不变"
              : (delta > 0 ? "增加 " : "减少 ") + Math.abs(delta) + " 条"}
            ，上游调用
            {extra === 0
              ? "次数不变"
              : (extra > 0 ? "增加 " : "减少 ") + Math.abs(extra) + " 次"}
            。
            {m.refused > 0
              ? "入口拒绝 " +
                m.refused +
                " 条。快速拒绝可能拉低延迟，需同时关注可用率。"
              : m.source > 0
                ? "最低可用包含 " + m.source + " 条简版原文，完整回答不包含。"
                : m.switched > 0
                  ? "备用模型接住 " +
                    m.switched +
                    " 条，请检查主模型健康和并发余量。"
                  : "结合失败数判断耗时是否真的改善。"}
          </p>
          <Trace row={rows[index]} limit={c.deadline} />
        </div>
      </div>
      <div className="links15">
        <a href="/paths/#resilience">
          阅读生产架构路线 <ArrowRight size={16} />
        </a>
        <a href="#design">拆解网关设计 ↓</a>
        <a href="#source">TypeScript 源码 ↓</a>
      </div>
    </section>
  );
}
