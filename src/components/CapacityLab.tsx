import { useState } from "react";
import {
  GiB,
  base,
  cases,
  models,
  plan,
  runs,
  measure,
  type Plan,
} from "../capacity";
import "../styles/capacity.css";
const gb = (x: number) => (x / GiB).toFixed(2);
const fields = [
  ["input", "输入 Token", 512, 32768, 512],
  ["output", "最大输出", 128, 4096, 128],
  ["count", "同时请求", 1, 32, 1],
  ["reserve", "运行预留", 1, 6, 1],
] as const;
export function CapacityLab() {
  const [p, set] = useState(base),
    [scene, choose] = useState<number | null>(0);
  const r = plan(p),
    m = models[p.model];
  function change(next: Partial<Plan>) {
    choose(null);
    set({ ...p, ...next });
  }
  const items: [string, number][] = [
    ["权重与比例", r.weights],
    ["运行预留", r.fixed],
    ["KV 缓存", r.kv],
    ["其他模型", r.neighbor],
  ];
  const span = Math.max(r.budget, r.total);
  return (
    <div className="cap-lab">
      <div className="cap-tabs" role="group" aria-label="容量场景">
        {cases.map(([name, c], i) => (
          <button
            key={name}
            aria-pressed={i === scene}
            onClick={() => {
              choose(i);
              set(c);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="cap-grid">
        <section className="cap-input">
          <div className="cap-fields">
            <label>
              模型结构
              <select
                value={p.model}
                onChange={(e) =>
                  change({ model: e.target.value as Plan["model"] })
                }
              >
                {Object.entries(models).map(([key, m]) => (
                  <option key={key} value={key}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              单卡显存
              <select
                value={p.memory}
                onChange={(e) => change({ memory: Number(e.target.value) })}
              >
                {[8, 12, 16, 24, 32, 48, 80].map((n) => (
                  <option key={n} value={n}>
                    {n} GiB
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="cap-row">
            <b>权重位宽</b>
            <div className="cap-bits">
              {([16, 8, 4] as const).map((bits) => (
                <button
                  key={bits}
                  aria-pressed={p.bits === bits}
                  onClick={() => change({ bits })}
                >
                  {bits} 位
                </button>
              ))}
            </div>
          </div>
          {fields.map(([k, title, min, max, step]) => (
            <label key={k} className="cap-slider">
              <span>
                {title}
                <b>
                  {p[k]}
                  {k === "reserve" ? " GiB" : ""}
                </b>
              </span>
              <input
                type="range"
                aria-label={title}
                min={min}
                max={max}
                step={step}
                value={p[k]}
                onChange={(e) => change({ [k]: Number(e.target.value) })}
              />
            </label>
          ))}
          <label className="cap-check">
            <input
              type="checkbox"
              checked={p.resident}
              onChange={(e) => change({ resident: e.target.checked })}
            />
            另一个模型常驻 4 GiB
          </label>
        </section>
        <section className="cap-result" aria-live="polite">
          <div className="cap-row">
            <small>单卡峰值估算</small>
            <b className="cap-verdict" data-over={r.headroom < 0}>
              {r.status}
            </b>
          </div>
          <div className="cap-total">
            <strong>{gb(r.total)}</strong> / {p.memory} GiB
          </div>
          <div className="cap-bar" aria-hidden="true">
            {items.map(([k, x], i) => (
              <i
                key={k}
                className={"cap-c" + i}
                style={{ width: (x / span) * 100 + "%" }}
              />
            ))}
            {r.headroom < 0 && (
              <em style={{ left: (r.budget / span) * 100 + "%" }} />
            )}
          </div>
          <div className="cap-legend">
            {items.map(([k, x], i) => (
              <span key={k}>
                <i className={"cap-c" + i} />
                {k} <b>{gb(x)}</b>
              </span>
            ))}
          </div>
          <div className="cap-stats">
            {[
              ["每条 KV", gb(r.perRequest) + " GiB"],
              ["可同时容纳", r.admitted + " / " + p.count],
              ["待处理", r.waiting + " 条"],
            ].map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <b>{v}</b>
              </div>
            ))}
          </div>
          <p>
            {r.headroom < 0 ? "超出" : "剩余"}{" "}
            <b>{gb(Math.abs(r.headroom))} GiB</b>。
            {!r.fits
              ? "当前配置连一条完整请求都放不下。只排队无法解决，需调整权重、长度或设备容量。"
              : "按每条 " +
                r.tokens +
                " 个位置估算，显存最多可容纳 " +
                r.fits +
                " 条等长序列。实际并发还受引擎和延迟目标限制。"}
          </p>
          <details>
            <summary>查看计算过程</summary>
            <p>
              权重为 {m.params / 1e9} 十亿参数 × {p.bits} 位 ÷ 8，约 {gb(r.raw)}{" "}
              GiB。分组比例另占 {gb(r.metadata)} GiB。
            </p>
            <p>
              每个位置的缓存为 2 × {m.layers} 层 × {m.heads} 个 KV 头 × {m.dim}{" "}
              维 × 2 字节，即 {r.perToken / 1024} KiB。每条序列按 16
              个位置一块，预留 {r.slots} 个位置。
            </p>
            <p>
              缓存可用空间为 {p.memory} − {gb(r.weights)} − {p.reserve} −{" "}
              {gb(r.neighbor)} ≈ {gb(r.available)}{" "}
              GiB。除以每条预算，向下取整并限制最少为零。所有计算先按字节完成。
            </p>
          </details>
        </section>
      </div>
    </div>
  );
}
export function Throughput() {
  const [first, setFirst] = useState(500),
    [step, setStep] = useState(20);
  return (
    <section id="throughput" className="cap-perf">
      <h2>吞吐更高，达标请求更少？</h2>
      <p>
        两组独立的十秒模拟记录，每条请求输出 101 个 Token。调节首个 Token
        等待时间与后续平均间隔的上限，观察达标请求数。这里的样本固定，不根据上方显存估算预测速度。
      </p>
      <div className="cap-fields">
        <label className="cap-slider">
          <span>
            首个 Token 上限<b>{first} ms</b>
          </span>
          <input
            type="range"
            aria-label="首个 Token 上限"
            min={200}
            max={1000}
            step={50}
            value={first}
            onChange={(e) => setFirst(+e.target.value)}
          />
        </label>
        <label className="cap-slider">
          <span>
            后续平均间隔<b>{step} ms</b>
          </span>
          <input
            type="range"
            aria-label="后续平均间隔"
            min={10}
            max={40}
            value={step}
            onChange={(e) => setStep(+e.target.value)}
          />
        </label>
      </div>
      {runs.map((rows, i) => {
        const a = measure(rows, 10, first, step);
        return (
          <div key={i} className="cap-run">
            <div className="cap-row">
              <b>
                {i ? "B 组" : "A 组"} · {a.throughput} Token/s
              </b>
              <b>
                {a.passed} / {rows.length} 达标
              </b>
            </div>
            <div className="cap-dots">
              {a.details.map(({ pass }, j) => (
                <span key={j} data-pass={pass}>
                  {pass ? "达标" : "超时限"}
                </span>
              ))}
            </div>
            <small>达标吞吐 {a.goodput} 请求/秒</small>
            <details>
              <summary>查看各请求耗时</summary>
              {rows.map((r, j) => (
                <p key={j}>
                  #{j + 1}　首个 {r.first} ms　·　后续 {a.details[j].step}{" "}
                  ms　·　{a.details[j].pass ? "达标" : "未达标"}
                </p>
              ))}
            </details>
          </div>
        );
      })}
    </section>
  );
}
