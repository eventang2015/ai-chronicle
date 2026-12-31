import { useState } from "react";
import { base, forecast, duration, presets, type Plan } from "../availability";
import "../styles/availability.css";

const sliders = [
  ["gap", "投影回退", 0, 15, 1, "秒"],
  ["prepare", "备区准备", 10, 120, 5, "秒"],
  ["pods", "执行副本", 8, 96, 4, "个"],
  ["quota", "模型配额", 600, 4800, 100, "次/秒"],
  ["incoming", "实时新增", 0, 3000, 100, "张/秒"],
  ["retry", "每百张额外尝试", 0, 60, 5, "次"],
] as const;
const amount = (n: number) => n.toLocaleString("en-US");
export function AvailabilityLab() {
  const [plan, set] = useState<Plan>(base);
  const [minute, seek] = useState(10);
  const r = forecast(plan);
  const upper = Math.max(...r.series);
  const x = (i: number) => i * 25,
    y = (n: number) => 132 - (125 * n) / upper;
  const end = r.net > 0 ? Math.min(20, 1000000 / r.net / 60) : 20;
  const curve = `0,${y(1000000)} ${x(end)},${y(r.series[20])} 500,${y(r.series[20])}`;
  const status =
    r.gate ??
    (r.seconds > 120 ? "接管超时" : r.drain === null ? "无法追平" : "允许接管");
  return (
    <>
      <div className="ha-tabs">
        {presets.map((s) => (
          <button
            key={s.name}
            aria-pressed={
              sliders.every(([k]) => s.plan[k] === plan[k]) &&
              s.plan.fenced === plan.fenced &&
              s.plan.verified === plan.verified
            }
            onClick={() => {
              set(s.plan);
              seek(10);
            }}
          >
            {s.name}
          </button>
        ))}
      </div>
      <div className="ha-console">
        <aside>
          <div className="ha-row">
            <strong>演练参数</strong>
            <button
              onClick={() => {
                set(base);
                seek(10);
              }}
            >
              重置 ↺
            </button>
          </div>
          <div className="ha-switches">
            <label>
              <input
                type="checkbox"
                checked={plan.fenced}
                onChange={(e) => set({ ...plan, fenced: e.target.checked })}
              />
              已隔离 A 区写入
            </label>
            <label>
              <input
                type="checkbox"
                checked={plan.verified}
                onChange={(e) => set({ ...plan, verified: e.target.checked })}
              />
              发券已对账
            </label>
          </div>
          <div className="ha-sliders">
            {sliders.map(([k, title, min, max, step, unit]) => (
              <label key={k}>
                <span className="ha-row">
                  {title}
                  <b>
                    {amount(plan[k])} {unit}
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
        <div className="ha-panel">
          <div className="ha-verdict" aria-live="polite">
            <div className="ha-row">
              <small>主区 A　→　备区 B</small>
              <strong className={status === "允许接管" ? "" : "ha-alert"}>
                {status}
              </strong>
            </div>
            <p>
              {r.gate
                ? !plan.fenced
                  ? "不能确认旧主已停写，B 区保持只读。切换流量无法阻止旧进程提交。"
                  : plan.gap > 5
                    ? "投影回退超过 5 秒目标，先恢复缺失数据并核对受理记录。"
                    : "沿原发券操作号查询，未确定结果前暂停该业务写入。"
                : "预计 " +
                  r.seconds +
                  " 秒恢复受理，" +
                  (r.seconds <= 120 ? "符合" : "超过") +
                  " 120 秒目标。" +
                  (r.drain === null
                    ? "新增流量已占满处理能力。"
                    : "此后还需 " + duration(r.drain) + " 清空积压。")}
            </p>
          </div>
          <div className="ha-metrics">
            {[
              ["接管用时", r.gate ? "暂停" : r.seconds + " 秒"],
              ["有效完成 / 秒", amount(r.done)],
              ["净消化 / 秒", amount(r.net)],
            ].map(([key, value]) => (
              <div key={key}>
                <small>{key}</small>
                <b>{value}</b>
              </div>
            ))}
          </div>
          <div className="ha-chart">
            <div className="ha-row">
              <strong>
                {r.gate ? "假设解除阻塞后" : "接管后"} · 第 {minute} 分钟
              </strong>
              <b>{amount(r.series[minute])} 张</b>
            </div>
            <svg
              viewBox="-5 0 510 138"
              role="img"
              aria-label={
                "接管后预计积压从一百万张变为二十分钟时的" + r.series[20] + "张"
              }
            >
              {[7, 38, 69, 100, 132].map((h) => (
                <path
                  key={h}
                  d={"M0 " + h + "h500"}
                  stroke="var(--rule)"
                  strokeDasharray="4 4"
                />
              ))}
              <polygon
                points={"0,132 " + curve + " 500,132"}
                fill="var(--blue)"
                opacity=".09"
              />
              <polyline
                points={curve}
                fill="none"
                stroke="var(--blue)"
                strokeWidth="3"
              />
              <path
                d={"M" + x(minute) + " 5V132"}
                stroke="var(--sub)"
                strokeDasharray="4 3"
              />
              <circle
                cx={x(minute)}
                cy={y(r.series[minute])}
                r="5"
                fill="var(--blue)"
              />
            </svg>
            <input
              aria-label="接管后的分钟数"
              type="range"
              min={0}
              max={20}
              value={minute}
              onChange={(e) => seek(e.target.valueAsNumber)}
            />
            <div className="ha-row">
              <small>0 分钟</small>
              <small>10 分钟</small>
              <small>20 分钟</small>
            </div>
          </div>
          <p className="ha-tip">
            若要在 10 分钟内追平，至少需要 <b>{r.requiredPods} 个副本</b> 和{" "}
            <b>{amount(r.minRate)} 次/秒</b> 的模型配额。
            {plan.quota < r.minRate
              ? "当前配额不足，仅扩副本无法达标。"
              : plan.pods < r.requiredPods
                ? "配额已足够，仍需增加执行副本。"
                : "当前配置满足稳态估算。"}
          </p>
        </div>
      </div>
    </>
  );
}
