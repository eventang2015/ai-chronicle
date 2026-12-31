import { useState, useRef } from "react";
import { ArrowLeft, ArrowRight, RotateCcw } from "lucide-react";
import {
  defaults,
  scenarios,
  run,
  type Options,
  type Scenario,
} from "../coordination";
import "../styles/coordination.css";
const money = (n: number | null) => (n === null ? "待返回" : "¥" + n / 100);
export function Coordination() {
  const wire = useRef<HTMLDetailsElement>(null);
  function showMessage(step: number) {
    choose(step);
    if (wire.current) {
      wire.current.open = true;
      wire.current.querySelector("pre")?.scrollTo(0, 0);
      wire.current.scrollIntoView({ block: "nearest" });
    }
  }
  const [mode, setMode] = useState<Scenario>("lost");
  const [c, change] = useState<Options>(defaults);
  const [selected, choose] = useState<number | null>(0);
  const { events, final } = run(mode, c);
  const last = events.length - 1;
  const current = selected ?? last;
  const e = events[current];
  const s = e.state;
  function reset() {
    change(defaults);
    choose(null);
  }
  function adjust(patch: Partial<Options>) {
    change({ ...c, ...patch });
    choose(null);
  }
  function toggle(
    key: "approval" | "recovery" | "financeFirst",
    label: string,
  ) {
    return (
      <label>
        <input
          type="checkbox"
          checked={c[key]}
          onChange={() => adjust({ [key]: !c[key] })}
        />
        {label}
      </label>
    );
  }
  return (
    <section className="co-lab">
      <div className="co-tabs" role="group" aria-label="选择场景">
        {scenarios.map(([id, title]) => (
          <button
            key={id}
            aria-pressed={mode === id}
            onClick={() => {
              setMode(id);
              choose(null);
            }}
          >
            {title}
          </button>
        ))}
      </div>
      <div className="co-policy">
        <div>
          {toggle("approval", "本次已审批")}
          {toggle("recovery", "自动恢复")}
          {toggle("financeFirst", "预算先返回")}
        </div>
        <label>
          预算 <b>¥{c.limit}</b>
          <input
            type="range"
            min="1000"
            max="1800"
            step="20"
            aria-label="预算上限"
            value={c.limit}
            onChange={(ev) => adjust({ limit: +ev.target.value })}
          />
        </label>
        <button onClick={reset}>
          <RotateCcw size={14} />
          恢复默认
        </button>
      </div>
      <div className="co-result" aria-live="polite">
        <strong>{final.status}</strong>
        <span>
          最终结果　·　预留 {money(final.held)}　/　草稿 {final.drafts}{" "}
          张　/　协议调用 {final.calls} 次
        </span>
      </div>
      <div className="co-panel">
        <aside>
          <div className="co-caption">
            <b>事件回放</b>
            <button onClick={() => choose(0)}>从头查看</button>
          </div>
          <div className="co-steps">
            {events.map((x, j) => (
              <button
                key={j}
                aria-label={"步骤 " + (j + 1) + " " + x.title}
                aria-pressed={j === current}
                onClick={() => choose(j)}
              >
                <small>{String(j + 1).padStart(2, "0")}</small>
                <span>{x.title}</span>
                <em>{x.channel}</em>
              </button>
            ))}
          </div>
        </aside>
        <div className="co-view">
          <div className="co-caption">
            <button
              disabled={current === 0}
              onClick={() => choose(current - 1)}
            >
              <ArrowLeft size={15} />
              上一步
            </button>
            <span>
              步骤 {current + 1} / {events.length}
            </span>
            <button
              disabled={current === last}
              onClick={() => choose(current + 1)}
            >
              下一步
              <ArrowRight size={15} />
            </button>
          </div>
          <div className="co-head" aria-live="polite">
            <small>
              {e.channel}　/　{e.actor}
            </small>
            <h2>{e.title}</h2>
            <p>{e.reason}</p>
          </div>
          <div className="co-map">
            <div data-active={e.actor === "库存工具"}>
              <span>MCP · 库存</span>
              <strong>
                {s.stock === null ? "待查询" : s.stock + " 台可用"}
              </strong>
            </div>
            <div data-active={e.actor === "预算助手"}>
              <span>A2A · 预算</span>
              <strong>{money(s.budget)}</strong>
            </div>
            <div data-active={e.actor === "报价助手"}>
              <span>A2A · 报价</span>
              <strong>{s.quote === null ? s.task : money(s.quote)}</strong>
            </div>
          </div>
          <div className="co-join">↓　共享记录 v{s.version}　↓</div>
          <div className="co-ledger">
            <div>
              预算预留<b>{money(s.held)}</b>
            </div>
            <div>
              实际草稿<b>{s.drafts} 张</b>
            </div>
            <div>
              协议调用<b>{s.calls} 次</b>
            </div>
          </div>
          <p className="co-hint">
            此处展示步骤结束时的模拟记录。顶部显示整次运行的最终结果。金额在报文中以分表示。
          </p>
          <details ref={wire} className="co-wire">
            <summary>
              {e.channel === "A2A" || e.channel === "MCP"
                ? "查看协议请求与响应"
                : "查看本步业务数据"}
            </summary>
            <pre key={current} tabIndex={0}>
              {JSON.stringify(e.data, null, 2)}
            </pre>
          </details>
          <div className="co-links">
            <button onClick={() => showMessage(2)}>库存工具报文</button>
            <button onClick={() => showMessage(3)}>询价消息</button>
            <button onClick={() => choose(last)}>最终状态</button>
          </div>
        </div>
      </div>
    </section>
  );
}
