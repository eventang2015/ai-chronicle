import { useEffect, useState, type ReactNode } from "react";
import { RotateCcw, ArrowUpRight } from "lucide-react";
import { at, url } from "../data";
import { schedule, chunk, verify, route } from "../inference";
import "../styles/inference.css";

import { experiments } from "../experiments";
function Range({
  title,
  value,
  min,
  max,
  set,
  display,
}: {
  title: string;
  value: number;
  min: number;
  max: number;
  set: (n: number) => void;
  display?: string;
}) {
  return (
    <label className="dial">
      <span>
        {title}
        <b>{display ?? value}</b>
      </span>
      <input
        aria-label={title}
        aria-valuetext={display ?? String(value)}
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => set(Number(e.target.value))}
      />
    </label>
  );
}
function Panel({
  controls,
  metrics,
  summary,
  children,
}: {
  controls: ReactNode;
  metrics: [string, string | number][];
  summary: string;
  children: ReactNode;
}) {
  return (
    <div className="sim-grid">
      <div className="sim-controls">{controls}</div>
      <div className="sim-result">
        <div className="sim-metrics" aria-live="polite">
          {metrics.map(([label, n]) => (
            <div key={label}>
              <small>{label}</small>
              <strong>{n}</strong>
            </div>
          ))}
        </div>
        {children}
        <p className="insight" aria-live="polite">
          {summary}
        </p>
      </div>
    </div>
  );
}
function Batch() {
  const [length, L] = useState(8),
    [slots, S] = useState(2),
    [equal, E] = useState(false);
  const lengths = equal ? [length, length, length, length] : [length, 2, 3, 1];
  const fixed = schedule(lengths, slots, false),
    flow = schedule(lengths, slots, true);
  const max = Math.max(flow.rounds, fixed.rounds);
  const saved = fixed.rounds - flow.rounds;
  const diff = fixed.jobs[3].end - flow.jobs[3].end;
  return (
    <Panel
      controls={
        <>
          <Range
            title={equal ? "每条请求长度" : "请求 A 长度"}
            min={4}
            max={12}
            value={length}
            set={L}
          />
          <Range title="并发位置" min={1} max={3} value={slots} set={S} />
          <label className="equal">
            <input
              type="checkbox"
              checked={equal}
              onChange={(e) => E(e.target.checked)}
            />
            让所有请求等长
          </label>
          <p>{lengths.map((n, i) => "ABCD"[i] + " · " + n).join("　")} 轮</p>
        </>
      }
      metrics={[
        ["固定批次", fixed.rounds + " 轮"],
        ["连续调度", flow.rounds + " 轮"],
        ["节省轮数", saved],
      ]}
      summary={
        "请求 D 在固定批次第 " +
        fixed.jobs[3].end +
        " 轮结束，连续调度下" +
        (diff ? "提前 " + diff + " 轮。" : "完成时间相同。") +
        (slots === 1
          ? "只有一个位置，两种方式都只能串行。"
          : equal
            ? "请求同时结束，没有空位可以提前复用。"
            : "空位能提前给下一条请求。实际耗时还取决于每轮计算量。")
      }
    >
      <div className="bars">
        {[fixed, flow].map((s, k) => (
          <div key={k}>
            <div className="lane-title">
              <b>{k ? "连续调度" : "固定批次"}</b>
              <span>平均排队 {s.wait} 轮</span>
            </div>
            {Array.from({ length: slots }, (_, i) => (
              <div
                className="lane"
                key={i}
                style={{ backgroundSize: 100 / max + "% 100%" }}
              >
                {s.jobs
                  .filter((j) => j.lane === i)
                  .map((j) => (
                    <span
                      key={j.id}
                      className={"job job-" + j.id}
                      style={{
                        left: (100 * j.start) / max + "%",
                        width: (100 * j.length) / max + "%",
                      }}
                      title={
                        j.id + " · 第 " + (j.start + 1) + " 到 " + j.end + " 轮"
                      }
                    >
                      {j.id}
                    </span>
                  ))}
              </div>
            ))}
          </div>
        ))}
      </div>
      <small>横轴为轮次，每行代表一个位置。浅色空格表示空闲。</small>
    </Panel>
  );
}
function Prefill() {
  const [budget, B] = useState(12),
    [active, A] = useState(4);
  const chunks = chunk(budget, active);
  return (
    <Panel
      controls={
        <>
          <Range
            title="每轮 token 预算"
            min={4}
            max={20}
            value={budget}
            set={B}
          />
          <Range title="活跃会话" min={1} max={8} value={active} set={A} />
          <p>假设会话在整个过程中保持活跃，每轮优先安排已有会话。</p>
        </>
      }
      metrics={[
        ["每轮可读", Math.max(0, budget - active)],
        ["所需轮数", chunks.length || "等待"],
        ["末轮读取", chunks.at(-1) ?? 0],
      ]}
      summary={
        chunks.length
          ? "每轮最多读取 " +
            (budget - active) +
            " 个新 token。分块越细，单轮插入的工作越少，但新请求要经历更多次调度。"
          : "现有会话已占满预算。调高预算或减少并发，避免新请求一直等待。"
      }
    >
      <div className="chunk-list">
        {chunks.length ? (
          chunks.map((n, i) => (
            <div key={i}>
              <span>第 {i + 1} 轮</span>
              <div className="chunk-track">
                <i style={{ width: (100 * active) / budget + "%" }} />
                <b style={{ width: (100 * n) / budget + "%" }} />
              </div>
              <strong>{n}</strong>
            </div>
          ))
        ) : (
          <p>没有可用的输入预算</p>
        )}
      </div>
      <small>
        浅蓝表示持续输出，深蓝表示本轮读取的新输入，数字为新输入量。
      </small>
    </Panel>
  );
}
function Draft() {
  const [size, K] = useState(4),
    [first, F] = useState(3);
  const d = verify(size, first);
  const delta = d.base - d.elapsed;
  return (
    <Panel
      controls={
        <>
          <Range title="草稿长度" min={1} max={8} value={size} set={K} />
          <Range
            title="首次分歧"
            min={1}
            max={size + 1}
            value={Math.min(first, size + 1)}
            set={F}
            display={first > size ? "全部猜对" : "第 " + first + " 项"}
          />
          <p>本例只演示单轮贪心解码，忽略结束符。核验耗时固定，便于比较。</p>
        </>
      }
      metrics={[
        ["本轮输出", d.emitted + " 项"],
        ["直接生成", d.base + " ms"],
        ["起草与核验", d.elapsed + " ms"],
      ]}
      summary={
        (delta > 0
          ? "节省 " + delta + " ms。"
          : delta === 0
            ? "两者耗时相同。"
            : "反而多花 " + -delta + " ms。") +
        (first > size
          ? "草稿完全匹配，可以再取目标模型的下一个预测。"
          : "只保留前 " +
            d.accepted +
            " 项。目标模型纠正下一项，后面的草稿基于旧前缀，必须丢弃。")
      }
    >
      <div className="draft-strip">
        <b>草稿与核验</b>
        <div>
          {Array.from({ length: size }, (_, i) => (
            <span
              key={i}
              className={i < d.accepted ? "ok" : i === d.accepted ? "miss" : ""}
            >
              {i + 1}
              <small>
                {i < d.accepted ? "接受" : i === d.accepted ? "改写" : "舍弃"}
              </small>
            </span>
          ))}
        </div>
        <b>本轮实际输出</b>
        <div>
          {Array.from({ length: d.accepted }, (_, i) => (
            <span key={i} className="ok">
              {i + 1}
            </span>
          ))}
          <span className="fix">{first > size ? "追加" : "纠正"}</span>
        </div>
      </div>
    </Panel>
  );
}
function Routing() {
  const [limit, T] = useState(60);
  const r = route(limit);
  return (
    <Panel
      controls={
        <>
          <Range title="强模型阈值" min={0} max={100} value={limit} set={T} />
          <p>
            试试 0、50、100
            三个阈值。观察「发票抬头」与「跨区换货」，哪一条值得升级？
          </p>
        </>
      }
      metrics={[
        ["强模型调用", r.strong + " 次"],
        ["总成本", r.cost + " 点"],
        ["验收通过", r.passed + " / 8"],
      ]}
      summary={
        "每条通过的工单平均花费 " +
        (r.cost / r.passed).toFixed(2) +
        " 点。" +
        (limit <= 65
          ? "强模型错答了「发票抬头」，高分也可能选错。"
          : "「发票抬头」回到轻量模型并通过，但「跨区换货」也被分给了轻量模型，未能通过。") +
        " 路由分只预测相对偏好。"
      }
    >
      <table className="route-results">
        <thead>
          <tr>
            <th>工单</th>
            <th>分数</th>
            <th>模型</th>
            <th>验收</th>
          </tr>
        </thead>
        <tbody>
          {r.rows.map((row) => (
            <tr key={row.name}>
              <td>{row.name}</td>
              <td>{row.score}</td>
              <td className={row.upgrade ? "use-strong" : ""}>
                {row.upgrade ? "强" : "轻量"}
              </td>
              <td className={!row.pass ? "miss" : ""}>
                {row.pass ? "通过" : "未通过"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
export function InferenceLab() {
  const [selected, set] = useState(0),
    [epoch, reset] = useState(0);
  useEffect(() => {
    const read = () => {
      const position = experiments.findIndex(
        (e) => e.key === location.hash.slice(1),
      );
      set(Math.max(0, position));
      if (position >= 0)
        requestAnimationFrame(() =>
          document.querySelector(".sim")?.scrollIntoView({ block: "start" }),
        );
    };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  const e = experiments[selected];
  const Active = [Batch, Prefill, Draft, Routing][selected];
  return (
    <div className="sim">
      <div className="sim-tabs">
        {experiments.map((t, i) => (
          <a
            key={t.key}
            aria-current={i === selected ? "page" : undefined}
            href={"#" + t.key}
          >
            <small>0{i + 1}</small>
            {t.label}
          </a>
        ))}
      </div>
      <div className="sim-title">
        <h2>{e.question}</h2>
        <button type="button" onClick={() => reset((n) => n + 1)}>
          <RotateCcw size={15} />
          重置
        </button>
      </div>
      <p>{e.context}</p>
      <Active key={epoch} />
      <div className="sim-links">
        <b>回到原理</b>
        {e.ids.map((id) => (
          <a key={id} href={url(id)}>
            {at(id).name} <ArrowUpRight size={16} />
          </a>
        ))}
        <a href="/paths/#serving">完整路线 →</a>
      </div>
    </div>
  );
}
