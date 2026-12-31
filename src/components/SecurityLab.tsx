import { useState } from "react";
import {
  stages,
  controls,
  defaults,
  presets,
  runReview,
  type Settings,
} from "../security";
import "../styles/security.css";
const states = { pass: "通过", deny: "已阻止", wait: "待确认", done: "已送审" };
const results: Record<string, string> = {
  STALE: "需要重新确认",
  APPROVAL: "等待复核人确认",
  QUEUED: "已进入复核队列",
};
export function SecurityLab() {
  const [s, update] = useState<Settings>(defaults);
  const [scene, setScene] = useState<number | null>(0);
  const [inspect, focus] = useState<number | null>(null);
  const r = runReview(s),
    last = r.events.at(-1)!;
  const active = inspect ?? last.index;
  const event = r.events[active];
  function load(i: number) {
    setScene(i);
    focus(null);
    update({ ...defaults, ...presets[i][1] });
  }
  function toggle(k: keyof Settings) {
    setScene(null);
    focus(null);
    update({ ...s, [k]: !s[k] });
  }
  return (
    <div className="sec-lab">
      <div className="sec-tabs" role="group" aria-label="送审场景">
        {presets.map(([label], i) => (
          <button
            key={label}
            aria-pressed={scene === i}
            onClick={() => load(i)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="sec-overview">
        <div aria-live="polite" data-state={last.outcome}>
          <small>
            EX-17　/　{scene === null ? "自定义条件" : presets[scene][0]}
          </small>
          <h2>{results[last.code] ?? "已阻止送审"}</h2>
        </div>
        <div className="sec-totals">
          {[
            ["模型字段", r.context ? Object.keys(r.context).length : 0],
            ["复核待办", r.rows],
            ["已存审计", r.persisted.length],
          ].map(([label, n]) => (
            <div key={label}>
              <strong>{n}</strong>
              <small>{label}</small>
            </div>
          ))}
        </div>
      </div>
      <div className="sec-body">
        <section className="sec-process">
          <div className="sec-row">
            <b>送审流程</b>
            <small>选择已执行的步骤</small>
          </div>
          <div className="sec-steps">
            {stages.map(([name], i) => {
              const e = r.events[i];
              return (
                <button
                  key={name}
                  disabled={!e}
                  aria-pressed={i === active}
                  onClick={() => focus(i)}
                >
                  <span>0{i + 1}</span>
                  <b>{name}</b>
                  <em data-state={e?.outcome}>
                    {e ? states[e.outcome] : "未执行"}
                  </em>
                </button>
              );
            })}
          </div>
        </section>
        <section className="sec-detail">
          <div className="sec-row">
            <b>
              0{active + 1}　{stages[active][0]}
            </b>
            <small>{event.code}</small>
          </div>
          <p>{event.reason}</p>
          <a href={"/technology/" + stages[active][1] + "/"}>阅读相关原理 ↗</a>
          <div className="sec-actions">
            {last.code === "APPROVAL" && (
              <button
                className="sec-confirm"
                onClick={() => toggle("approved")}
              >
                模拟复核人确认
              </button>
            )}
            {last.code === "STALE" && (
              <button onClick={() => load(0)}>重置为待确认样例</button>
            )}
            {active !== last.index && (
              <button onClick={() => focus(null)}>回到最终判断</button>
            )}
          </div>
          <div className="sec-fact">
            <small>
              本步审计 · {s.auditReady ? "已模拟保存" : "仅预览，未保存"}
            </small>
            <pre>{JSON.stringify(r.preview[active], null, 2)}</pre>
          </div>
        </section>
      </div>
      <details className="sec-controls">
        <summary>自定义 11 项条件</summary>
        <p>
          每次切换都从头计算。用「正常送审」作起点，逐项修改，再查看在哪一步停止。
        </p>
        <div>
          {controls.map(([k, label]) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={s[k]}
                onChange={() => toggle(k)}
              />
              {label}
            </label>
          ))}
        </div>
        <button onClick={() => load(0)}>还原初始条件</button>
      </details>
      <details className="sec-data">
        <summary>查看模型输入、复核待办与全部已存审计</summary>
        <pre>
          {JSON.stringify(
            { modelInput: r.context, review: r.receipt, audit: r.persisted },
            null,
            2,
          )}
        </pre>
      </details>
    </div>
  );
}
