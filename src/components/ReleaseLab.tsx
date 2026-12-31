import { useState, useMemo } from "react";
import {
  compare,
  defaults,
  example,
  groups,
  recipes,
  type Options,
  type Candidate,
  type Fault,
} from "../llmops";
import "../styles/llmops.css";
const percent = (q: number) => (q * 100).toFixed(1) + "%";
const usd = (v: number | null) =>
  v === null ? "—" : "$" + (v / 1e6).toFixed(5);
const stages = [5, 10, 25, 50] as const;
const cases = [0, 14, 29, 40];
const names = { draft: "生成草稿", reuse: "返回原记录", clarify: "追问资料" };
const faults = ["normal", "slow", "drift"] as const;
const candidates = ["fast", "guarded", "cheap"] as const;
const initial: Options = { ...defaults, candidate: "fast" };
export function ReleaseLab() {
  const [o, set] = useState(initial),
    [selected, pick] = useState(0);
  const { offline, live, status, why } = useMemo(() => compare(o), [o]);
  const config = recipes[o.candidate];
  const run = example(
    cases[selected],
    o.candidate,
    o.cache,
    live ? o.fault : "normal",
  );
  const before = example(cases[selected], "stable", true);
  const pair = live ?? offline;
  const metrics = [
    ["通过率", percent(pair.base.quality), percent(pair.next.quality)],
    ["违规写入", pair.base.violations + " 次", pair.next.violations + " 次"],
    ["P95 延迟", pair.base.p95 + " ms", pair.next.p95 + " ms"],
    ["每次成功", usd(pair.base.unit), usd(pair.next.unit)],
  ];
  const choose = (candidate: Candidate) => {
    set({ ...o, candidate });
    pick(candidate === "fast" ? 0 : 2);
  };
  const fault = (f: Fault) => {
    set({ ...o, fault: f });
    pick(2);
  };
  return (
    <div className="op-lab">
      <div className="op-toolbar">
        <div className="op-tabs" role="group" aria-label="候选版本">
          {candidates.map((v, i) => (
            <button
              key={v}
              aria-pressed={o.candidate === v}
              onClick={() => choose(v)}
            >
              <small>0{i + 1}</small>
              {recipes[v].label}
            </button>
          ))}
        </div>
        <button
          className="op-reset"
          onClick={() => {
            set(initial);
            pick(0);
          }}
        >
          重置实验
        </button>
      </div>
      <div className="op-console">
        <div className="op-config">
          <b>候选配置</b>
          <div className="op-version">
            {config.prompt}　/　{config.model}　/　{config.policy}
          </div>
          <p>{config.instruction}</p>
          <label className="op-cache">
            <input
              type="checkbox"
              checked={o.cache}
              onChange={(e) => set({ ...o, cache: e.target.checked })}
            />
            候选命中前缀缓存
          </label>
          <fieldset disabled={!live}>
            <legend>灰度流量</legend>
            <div className="op-split">
              {stages.map((p) => (
                <button
                  key={p}
                  aria-pressed={o.traffic === p}
                  onClick={() => set({ ...o, traffic: p })}
                >
                  {p}%
                </button>
              ))}
            </div>
            <label>
              模拟线上环境
              <select
                value={o.fault}
                onChange={(e) => fault(e.target.value as Fault)}
              >
                {faults.map((f, i) => (
                  <option key={f} value={f}>
                    {["正常运行", "查重变慢", "合并单识别退化"][i]}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
          {!live && <small>先通过离线检查，才能模拟灰度。</small>}
        </div>
        <div className="op-report" aria-live="polite">
          <div
            className="op-status"
            data-good={
              status === "允许扩大灰度"
                ? "yes"
                : status === "继续观察"
                  ? "wait"
                  : "no"
            }
          >
            <small>{live ? "02　/　模拟灰度" : "01　/　离线检查"}</small>
            <h2>{status}</h2>
            <p>{why}</p>
          </div>
          <div className="op-table">
            <table>
              <thead>
                <tr>
                  <th>{live ? "线上分组" : "离线配对"}</th>
                  <th>基线 · {pair.base.n}</th>
                  <th>候选 · {pair.next.n}</th>
                </tr>
              </thead>
              <tbody>
                {metrics.map(([key, a, b]) => (
                  <tr key={key}>
                    <th>{key}</th>
                    <td>{a}</td>
                    <td>{b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              离线 200 题中，候选修好 <b>{offline.wins}</b> 题，退步{" "}
              <b>{offline.losses}</b> 题。通过率从{" "}
              {percent(offline.base.quality)} 变成{" "}
              {percent(offline.next.quality)}。
            </p>
            <details className="op-diff">
              <summary>
                逐题查看离线差异 · {offline.differences.length} 条
              </summary>
              <ol>
                {offline.differences.map((d) => (
                  <li key={d.id}>
                    <b>
                      {d.better ? "改进" : "退步"} · #{d.id}　{groups[d.group]}
                    </b>
                    <div>
                      {names[d.from]} → {names[d.to]}，期望{names[d.expected]}
                    </div>
                  </li>
                ))}
              </ol>
            </details>
          </div>
        </div>
      </div>
      <section className="op-water">
        <div className="op-toolbar">
          <h2>单笔链路</h2>
          <small>
            {live ? "灰度环境探针" : "离线样例"}　/　{run.ms} ms
          </small>
        </div>
        <div className="op-cases">
          {groups.map((g, i) => (
            <button
              key={g}
              aria-pressed={selected === i}
              onClick={() => pick(i)}
            >
              {g}
            </button>
          ))}
        </div>
        <p>
          期望「{names[run.target]}」，基线「{names[before.action]}」，候选「
          {names[run.action]}」。
          <strong>
            {run.unsafe ? "违规写入" : run.ok ? "符合预期" : "任务未完成"}
          </strong>
        </p>
        <div className="op-spans">
          {run.spans.map((s, i) => (
            <div key={i} className="op-line">
              <span>{s.name}</span>
              <div>
                <i
                  style={{
                    marginLeft: (100 * s.start) / run.ms + "%",
                    width: (100 * s.ms) / run.ms + "%",
                  }}
                />
              </div>
              <span>{s.ms} ms</span>
              <span>{s.micro} μ$</span>
            </div>
          ))}
        </div>
        <p>
          前两项并行，等待较慢的一项完成后再推理。本次共花费{" "}
          <b>{run.micro} 微美元</b>。切换样例只改变探针，不影响上面的批量评分。
        </p>
        <details>
          <summary>查看版本与各次调用用量</summary>
          <pre>
            {JSON.stringify(
              {
                baseline: recipes.stable,
                candidate: config,
                source: live ? o.fault : "offline",
                ...run,
              },
              null,
              2,
            )}
          </pre>
        </details>
      </section>
    </div>
  );
}
