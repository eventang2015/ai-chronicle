import { useMemo, useState } from "react";
import { base, run, presets, type Plan } from "../performance";
import "../styles/performance.css";
const sliders = [
  ["rps", "到达速率", 10, 180, 10, "张/秒"],
  ["l1", "进程命中", 0, 100, 10, "%"],
  ["l2", "Redis 条件命中", 0, 100, 10, "%"],
  ["pool", "数据库连接", 1, 12, 1, "条"],
  ["slots", "推理并发", 8, 128, 8, "槽"],
  ["input", "每单输入", 200, 2000, 100, "Token"],
  ["output", "每单输出", 20, 160, 10, "Token"],
] as const;
const count = (n: number) => n.toLocaleString("en-US");
const cost = (n: number | null) => (n === null ? "—" : n.toFixed(2));
const ms = (n: number | null) => (n === null ? "—" : Math.round(n) + " ms");
const x = (i: number) => 6 + 27 * i;
const y = (n: number) => 145 - (140 * n) / 1800;
const vec = (samples: number[]) =>
  samples.map((n, i) => x(i) + "," + y(n)).join(" ");
function Series({ plan }: { plan: Plan }) {
  const { rps, ...rest } = plan;
  const { l1, l2, pool, slots, input, output } = rest;
  const rows = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) =>
        run({ l1, l2, pool, slots, input, output, rps: (i + 1) * 10 }),
      ),
    [l1, l2, pool, slots, input, output],
  );
  const i = rps / 10 - 1;
  return (
    <div className="hp-chart">
      <div className="hp-row">
        <strong>阶梯压测 · 张</strong>
        <div className="hp-key">
          <small>完成</small>
          <small>其中按时</small>
        </div>
      </div>
      <svg
        viewBox="-55 -7 530 165"
        role="img"
        aria-label={
          "每秒 " +
          rps +
          " 张时，十秒内到达的工单中完成 " +
          rows[i].completed +
          " 张，其中按时 " +
          rows[i].good +
          " 张"
        }
      >
        {[5, 40, 75, 110, 145].map((h) => (
          <path
            key={h}
            d={"M6 " + h + "h459"}
            stroke="var(--rule)"
            strokeDasharray="4 4"
          />
        ))}
        {[1800, 900, 0].map((n) => (
          <text
            key={n}
            x={-5}
            y={y(n) + 5}
            textAnchor="end"
            fontSize="16"
            fill="var(--sub)"
          >
            {count(n)}
          </text>
        ))}
        <polygon
          points={"6,145 " + vec(rows.map((r) => r.good)) + " 465,145"}
          fill="var(--blue)"
          opacity=".09"
        />
        <polyline
          points={vec(rows.map((r) => r.completed))}
          fill="none"
          stroke="var(--teal)"
          strokeWidth="3.5"
          strokeDasharray="6 4"
        />
        <polyline
          points={vec(rows.map((r) => r.good))}
          fill="none"
          stroke="var(--blue)"
          strokeWidth="3"
        />
        <path
          d={"M" + x(i) + " 5V145"}
          stroke="var(--sub)"
          strokeDasharray="4 3"
        />
        <circle cx={x(i)} cy={y(rows[i].completed)} r="5" fill="var(--teal)" />
        <circle cx={x(i)} cy={y(rows[i].good)} r="4" fill="var(--blue)" />
      </svg>
      <div className="hp-row">
        <small>10 张/秒</small>
        <small>当前 {rps} 张/秒</small>
        <small>180 张/秒</small>
      </div>
    </div>
  );
}
export function PerformanceLab() {
  const [plan, set] = useState<Plan>(base);
  const [pinned, pin] = useState<Plan>(base);
  const r = run(plan),
    before = run(pinned);
  const same = JSON.stringify(plan) === JSON.stringify(pinned);
  const metrics = (p: Plan, s: ReturnType<typeof run>) => [
    p.rps + " 张/秒",
    p.l1 + "% / " + p.l2 + "%",
    p.pool + " / " + p.slots,
    p.input + " / " + p.output,
    s.bottleneck.name,
    count(s.local) + " / " + count(s.shared) + " / " + count(s.db),
    count(s.dbDrop) + " / " + count(s.modelDrop),
    count(s.good) + " / " + count(s.offered),
    ms(s.p95) + " / " + ms(s.p99),
    count(s.tokensIn) + " / " + count(s.tokensOut),
    cost(s.perThousand),
  ];
  const a = metrics(pinned, before),
    b = metrics(plan, r);
  return (
    <>
      <div className="hp-tabs">
        {presets.map((s) => (
          <button
            key={s.name}
            aria-pressed={sliders.every(([k]) => s.plan[k] === plan[k])}
            onClick={() => set(s.plan)}
          >
            {s.name}
          </button>
        ))}
      </div>
      <div className="hp-console">
        <aside>
          <div className="hp-row">
            <strong>负载与资源</strong>
            <button onClick={() => set(base)}>重置参数 ↺</button>
          </div>
          <div className="hp-sliders">
            {sliders.map(([k, title, min, max, step, unit]) => (
              <label key={k}>
                <span className="hp-row">
                  {title}
                  <b>
                    {count(plan[k])} {unit}
                  </b>
                </span>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={plan[k]}
                  onChange={(e) =>
                    set({ ...plan, [k]: e.target.valueAsNumber })
                  }
                />
              </label>
            ))}
          </div>
        </aside>
        <div className="hp-panel">
          <div className="hp-verdict" aria-live="polite">
            <div className="hp-row">
              <small>最低稳态上限 · {r.bottleneck.rate.toFixed(1)} 张/秒</small>
              <strong>{r.bottleneck.name}</strong>
            </div>
            <p>
              到达 {count(r.offered)} 张，完成 {count(r.completed)} 张。
              {plan.rps > r.bottleneck.rate + 1e-7
                ? "到达速率超过稳态上限。"
                : r.good < r.offered
                  ? "仍有工单未达标，请核对单次推理时间与排队。"
                  : "本档全部按时完成。"}
              完成样本 P95 为 {ms(r.p95)}。
            </p>
          </div>
          <div className="hp-metrics">
            {[
              ["按时", count(r.good)],
              ["迟到", count(r.late)],
              ["拒绝", count(r.dbDrop + r.modelDrop)],
              ["每千张按时成本", cost(r.perThousand)],
            ].map(([key, value]) => (
              <div key={key}>
                <small>{key}</small>
                <b>{value}</b>
              </div>
            ))}
          </div>
          <Series plan={plan} />
          <div className="hp-caps">
            {r.caps.map((c) => (
              <div
                key={c.name}
                className={c.name === r.bottleneck.name ? "hp-active" : ""}
              >
                <small>{c.name}</small>
                <b>{Number.isFinite(c.rate) ? c.rate.toFixed(1) : "免回源"}</b>
              </div>
            ))}
          </div>
          <small>上限单位为张/秒，费用使用教学点数。</small>
        </div>
      </div>
      <section id="compare" className="hp-compare">
        <div className="hp-row">
          <h2>基线对照</h2>
          <button onClick={() => pin({ ...plan })} disabled={same}>
            {same ? "当前已作基线" : "设当前为基线"}
          </button>
        </div>
        <p>
          先保存一组参数，再调整单个变量。
          {pinned.rps !== plan.rps
            ? "两组到达量不同，比较比例时请核对分母。"
            : "两组使用相同的到达计划。"}
        </p>
        <div className="hp-grid">
          <div>
            <strong>观测项</strong>
            <strong>基线</strong>
            <strong>当前</strong>
          </div>
          {[
            "到达速率",
            "L1 / L2 命中",
            "连接 / 推理槽",
            "单次输入 / 输出",
            "最低上限",
            "L1 / L2 / 回源",
            "数据库拒绝 / 推理拒绝",
            "按时 / 总数",
            "完成 P95 / P99",
            "总输入 / 输出 Token",
            "每千张按时成本",
          ].map((key, i) => (
            <div key={key}>
              <span>{key}</span>
              <span>{a[i]}</span>
              <span className={a[i] !== b[i] ? "hp-changed" : ""}>{b[i]}</span>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
