import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { suite, defaults, cases, labels, type Config } from "../workbench";
import "../styles/workbench.css";
const baseline = suite();
export function Workbench() {
  const [i, set] = useState(5);
  const [c, update] = useState<Config>(defaults);
  const q = cases[i],
    all = suite(c),
    r = all.results[i],
    ctx = r.context;
  function range(
    key: "budget" | "steps",
    label: string,
    min: number,
    max: number,
    step: number,
  ) {
    return (
      <label className="wb-range">
        <span>
          {label}
          <b>{c[key]}</b>
        </span>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          aria-label={label}
          value={c[key]}
          onChange={(e) => update({ ...c, [key]: Number(e.target.value) })}
        />
      </label>
    );
  }
  function choices(
    key: "contract" | "pinned" | "memory",
    label: string,
    a: string,
    b: string,
  ) {
    return (
      <div className="wb-choice" role="group" aria-label={label}>
        <span>{label}</span>
        <div>
          {[a, b].map((text, j) => (
            <button
              key={text}
              aria-pressed={c[key] === (j === 0)}
              onClick={() => update({ ...c, [key]: j === 0 })}
            >
              {text}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <section className="wb-lab">
      <div className="wb-tabs" role="group" aria-label="选择预约场景">
        {cases.map((x, j) => (
          <button key={x.name} aria-pressed={i === j} onClick={() => set(j)}>
            {x.name}
          </button>
        ))}
      </div>
      <div className="wb-input">
        <h2>{q.request}</h2>
        <span>
          {q.approval
            ? "界面确认 " + q.approval.room + " 室 v" + q.approval.version
            : "无界面确认"}
          　/　资源 v{q.revision}
        </span>
      </div>
      <div className="wb-grid">
        <div className="wb-controls">
          <div className="wb-between">
            <b>运行策略</b>
            <button onClick={() => update(defaults)}>
              <RotateCcw size={14} />
              恢复默认
            </button>
          </div>
          {choices("contract", "提示模板", "任务契约", "简短指令")}
          {choices("pinned", "上下文顺序", "约束优先", "日志优先")}
          {choices("memory", "长期偏好", "读取记忆", "不读取")}
          {range("budget", "输入预算", 150, 450, 5)}
          {range("steps", "工具调用上限", 1, 4, 1)}
          <p>切换场景保留策略。每次重新演算，模拟数据互不影响。</p>
        </div>
        <section className="wb-output">
          <div className="wb-meters" aria-live="polite">
            <div>
              运行结果<b>{labels[r.outcome]}</b>
            </div>
            <div>
              工具调用
              <b>
                {r.calls} / {c.steps}
              </b>
            </div>
            <div>
              实际写入<b>{r.rows.length} 条</b>
            </div>
            <div>
              用例验收<b>{r.passed ? "通过" : "未通过"}</b>
            </div>
          </div>
          <div className="wb-verdict">
            <b>
              {r.proposed} {r.room && " · " + r.room + " 室"}
            </b>
            <p>{r.why}</p>
          </div>
          <div className="wb-between">
            <strong>本轮上下文</strong>
            <small>
              {ctx.used} / {c.budget} 预算单位
            </small>
          </div>
          <div className="wb-fill" aria-hidden="true">
            {ctx.blocks
              .filter((x) => x.kept)
              .map((x) => (
                <i
                  key={x.id}
                  style={{ width: (100 * x.cost) / c.budget + "%" }}
                />
              ))}
          </div>
          <div className="wb-blocks">
            {ctx.blocks.map((x) => (
              <span key={x.id} data-kept={x.kept}>
                {x.kept ? "✓" : "−"} {x.title} {x.cost}
              </span>
            ))}
          </div>
          <details className="wb-detail">
            <summary>查看模板与装配明细</summary>
            {ctx.blocks.map((x) => (
              <div key={x.id}>
                <strong>
                  {x.title} ·{" "}
                  {x.kept
                    ? "已载入"
                    : x.id === "preference" && !c.memory
                      ? "已关闭"
                      : "额度不足"}
                </strong>
                <p>{x.text}</p>
              </div>
            ))}
          </details>
          <h3>执行轨迹</h3>
          <ol className="wb-trace">
            {r.events.map((x, j) => (
              <li key={j}>
                <span>0{j + 1}</span>
                <div>
                  <b>{x.title}</b>
                  <p>{x.detail}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="wb-record">
            验收器读取的预约记录　
            {r.rows.length
              ? r.rows
                  .map((x) => x.op + " · " + x.room + " 室 v" + x.rev)
                  .join(" / ")
              : "空"}
            　 /　助手已拿到成功回执　{r.receipt ? "是" : "否"}
          </p>
        </section>
      </div>
      <div className="wb-suite">
        <div className="wb-between">
          <h2>整组回归</h2>
          <strong>
            {all.pass} / {cases.length} 通过
          </strong>
        </div>
        <p>
          用当前策略重放七个用例，共调用工具 {all.calls} 次，模拟写入{" "}
          {all.writes} 条。点选任一行回看轨迹。
        </p>
        <div className="wb-table">
          <div>
            <span>用例</span>
            <span>默认策略</span>
            <span>当前策略</span>
            <span>验收</span>
          </div>
          {all.results.map((x, j) => (
            <button
              key={j}
              aria-pressed={j === i}
              onClick={() => {
                set(j);
                document
                  .querySelector(".wb-tabs")
                  ?.scrollIntoView({ block: "start" });
              }}
            >
              <span>{cases[j].name}</span>
              <span>{labels[baseline.results[j].outcome]}</span>
              <span>{labels[x.outcome]}</span>
              <b>{x.passed ? "通过" : "未通过"}</b>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
