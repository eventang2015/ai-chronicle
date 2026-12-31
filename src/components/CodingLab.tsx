import { useState } from "react";
import {
  defaults,
  simulate,
  scenarios,
  stopText,
  expressions,
  type Config,
} from "../coding";
import "../styles/coding.css";
export function CodingLab() {
  const [cfg, set] = useState(defaults);
  const [focus, select] = useState<number | null>(null);
  const sim = simulate(cfg),
    last = sim.rounds.length - 1;
  const i = focus ?? last,
    round = sim.rounds[i];
  const previous = sim.rounds[i - 1];
  const visible = round.results.filter((x) => x.visible);
  const pass = round.results.filter((x) => x.pass).length;
  const [title, note] = stopText[sim.stop];
  function update(p: Partial<Config>) {
    set({ ...cfg, ...p });
    select(null);
  }
  return (
    <>
      <div className="cd-tabs" role="group" aria-label="工程场景">
        {scenarios.map(([name, p]) => {
          const value = { ...defaults, ...p };
          return (
            <button
              key={name}
              aria-pressed={JSON.stringify(cfg) === JSON.stringify(value)}
              onClick={() => update(value)}
            >
              {name}
            </button>
          );
        })}
      </div>
      <div className="cd-layout">
        <div className="cd-settings">
          <div className="cd-line">
            <b>执行条件</b>
            <small>Harness</small>
          </div>
          <label>
            反馈范围
            <select
              value={cfg.scope}
              onChange={(e) =>
                update({ scope: e.target.value as Config["scope"] })
              }
            >
              <option value="all">全部 6 条</option>
              <option value="local">普通地区 4 条</option>
              <option value="remote">偏远地区 2 条</option>
            </select>
          </label>
          <label className="cd-budget">
            <span>
              最多修改<b>{cfg.budget} 轮</b>
            </span>
            <input
              type="range"
              min="0"
              max="3"
              value={cfg.budget}
              onChange={(e) => update({ budget: +e.target.value })}
            />
          </label>
          <label className="cd-check">
            <input
              type="checkbox"
              checked={cfg.stale}
              onChange={(e) => update({ stale: e.target.checked })}
            />
            读取后文件发生变更
          </label>
          <label className="cd-check">
            <input
              type="checkbox"
              checked={cfg.reject}
              onChange={(e) => update({ reject: e.target.checked })}
            />
            尝试改写只读测试
          </label>
        </div>
        <div className="cd-trace">
          <div className="cd-line">
            <b>修改记录</b>
            <small>点选一轮查看差异</small>
          </div>
          <div className="cd-rounds">
            {sim.rounds.map((step, j) => (
              <button
                key={step.rule}
                aria-pressed={i === j}
                onClick={() => select(j)}
              >
                <span>{j === 0 ? "原始版本" : "第 " + j + " 轮"}</span>
                <b>{step.results.filter((r) => r.pass).length} / 6</b>
              </button>
            ))}
          </div>
          <div className="cd-editor">
            <div>
              <i />
              shipping.ts <span>freeShipping()</span>
            </div>
            <code>
              {previous ? (
                <>
                  <span className="cd-minus">
                    − {expressions[previous.rule]}
                  </span>
                  <span className="cd-plus">+ {expressions[round.rule]}</span>
                </>
              ) : (
                <span>return {expressions[round.rule]};</span>
              )}
            </code>
          </div>
          <p className="cd-failed">
            反馈中的失败项　<b>{round.failed.join(" · ") || "无"}</b>
          </p>
        </div>
      </div>
      <div className="cd-report" aria-live="polite">
        <div>
          <strong>{i < last ? "继续修改" : title}</strong>
          <p>
            {i < last
              ? round.next === "boundary"
                ? "exact 在 9900 分处失败，先让门槛包含等号。"
                : "偏远地区仍然免邮，将地区约束应用到会员和金额两条路径。"
              : note}
          </p>
        </div>
        <div className="cd-metrics">
          <div>
            <small>代理可见通过</small>
            <b>
              {visible.filter((x) => x.pass).length} / {visible.length}
            </b>
          </div>
          <div>
            <small>完整验收通过</small>
            <b>{pass} / 6</b>
          </div>
        </div>
      </div>
      <section className="cd-results" id="tests">
        <div className="cd-line">
          <h2>六张订单，逐条核验</h2>
          <small>
            {i === 0 ? "原始版本" : "第 " + i + " 轮"} · 金额单位为元
          </small>
        </div>
        <p>
          只有标记为「可见」的用例会影响下一轮决策。完整验收始终使用六条，点开可看具体条件。
        </p>
        {round.results.map((row) => (
          <details key={row.id}>
            <summary>
              <span>{row.label}</span>
              <span>{(row.cents / 100).toFixed(2)}</span>
              <span>{row.visible ? "可见" : "仅验收"}</span>
              <b className={row.pass ? "cd-ok" : "cd-bad"}>
                {row.pass ? "通过" : "失败"}
              </b>
            </summary>
            <p>
              {row.id} · {row.remote ? "偏远地区" : "普通地区"} ·{" "}
              {row.vip ? "会员" : "非会员"}。预期运费 {row.free ? 0 : 8}{" "}
              元，实际 {row.actual ? 0 : 8} 元。
            </p>
          </details>
        ))}
      </section>
    </>
  );
}
