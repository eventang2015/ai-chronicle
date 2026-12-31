import { useMemo, useState } from "react";
import {
  defaults,
  presets,
  experiment,
  estimate,
  modes,
  type Config,
} from "../training";
import "../styles/training.css";

export function TrainingLab() {
  const [cfg, setCfg] = useState(defaults),
    [scene, setScene] = useState<number | null>(0);
  const [idx, select] = useState(1),
    [layerRank, changeRank] = useState(8);
  const r = useMemo(() => experiment(cfg), [cfg]);
  const row = r.rows[idx],
    t = row.ticket,
    end = r.curve.at(-1)!;
  const ceiling = Math.max(
    1.5,
    Math.ceil(Math.max(...r.curve.flatMap((v) => [v.loss, v.valid])) * 2) / 2,
  );
  const point = (i: number, y: number) => [
    (i / Math.max(cfg.steps, 1)) * 500,
    Number((160 - (y / ceiling) * 156).toFixed(3)),
  ];
  const near = estimate(layerRank, 2, 4096, 4096, 32);
  function modify(p: Partial<Config>) {
    setScene(null);
    setCfg({ ...cfg, ...p });
  }
  const lines = ["loss", "valid"] as const;
  return (
    <div className="tr-lab">
      <div className="tr-tabs" role="group" aria-label="训练场景">
        {presets.map(([title, patch], i) => (
          <button
            key={title}
            aria-pressed={scene === i}
            onClick={() => {
              setScene(i);
              setCfg({ ...defaults, ...patch });
              select(i === 2 ? 8 : 1);
            }}
          >
            {title}
          </button>
        ))}
      </div>
      <div className="tr-board">
        <section className="tr-config">
          <div className="tr-heading">
            <b>低秩训练</b>
            <small>24 条示范</small>
          </div>
          <div className="tr-controls">
            <label>
              适配器秩
              <select
                value={cfg.rank}
                onChange={(e) =>
                  modify({ rank: Number(e.target.value) as 1 | 2 })
                }
              >
                <option value={1}>r = 1</option>
                <option value={2}>r = 2</option>
              </select>
            </label>
            <label>
              学习率
              <select
                value={cfg.rate}
                onChange={(e) => modify({ rate: Number(e.target.value) })}
              >
                {[0.05, 0.1, 0.25, 0.5, 1].map((rate) => (
                  <option key={rate} value={rate}>
                    {rate}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="tr-slider">
            <span>
              更新步数<b>{cfg.steps}</b>
            </span>
            <input
              type="range"
              aria-label="更新步数"
              value={cfg.steps}
              min={0}
              max={100}
              onChange={(e) => modify({ steps: +e.target.value })}
            />
          </label>
          <label className="tr-check">
            <input
              type="checkbox"
              checked={cfg.noisy}
              onChange={() => modify({ noisy: !cfg.noisy })}
            />
            将 8 条缺凭证示范标错
          </label>
          <div className="tr-rule">
            <b>售后政策</b>
            <div>
              {([7, 14] as const).map((days) => (
                <button
                  key={days}
                  aria-pressed={days === cfg.days}
                  onClick={() => modify({ days })}
                >
                  {days} 天
                </button>
              ))}
            </div>
          </div>
          <label className="tr-check">
            <input
              type="checkbox"
              checked={cfg.available}
              onChange={() => modify({ available: !cfg.available })}
            />
            可查到当前有效条款
          </label>
        </section>
        <section className="tr-chart">
          <div className="tr-heading">
            <b>损失曲线</b>
            <small>交叉熵 · 越低越好</small>
          </div>
          <div className="tr-values">
            {lines.map((k, i) => (
              <span key={k} className={"tr-" + k}>
                {i ? "验证" : "训练"} <b>{end[k].toFixed(3)}</b>
              </span>
            ))}
          </div>
          <div className="tr-plot">
            <div className="tr-ticks">
              {[ceiling, ceiling / 2, 0].map((v) => (
                <small key={v}>{v}</small>
              ))}
            </div>
            <svg
              viewBox="0 0 500 164"
              preserveAspectRatio="none"
              role="img"
              aria-label={
                "训练损失 " +
                end.loss.toFixed(3) +
                "，验证损失 " +
                end.valid.toFixed(3)
              }
            >
              {[4, 43, 82, 121, 160].map((y) => (
                <line
                  key={y}
                  x1="0"
                  y1={y}
                  x2="500"
                  y2={y}
                  stroke="var(--rule)"
                  strokeDasharray={y < 160 ? "4 4" : ""}
                />
              ))}
              {lines.map((k) => {
                const [x, y] = point(end.step, end[k]);
                return (
                  <g key={k} className={"tr-" + k}>
                    <polyline
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      vectorEffect="non-scaling-stroke"
                      points={r.curve
                        .map((v) => point(v.step, v[k]).join(","))
                        .join(" ")}
                    />
                    <circle cx={x} cy={y} r="4" fill="currentColor" />
                  </g>
                );
              })}
            </svg>
          </div>
          <div className="tr-axis">
            <small>起点</small>
            <small>{cfg.steps} 步</small>
          </div>
          <p>
            {cfg.noisy
              ? "凭证缺失被标成直接核验。观察训练损失下降时，验证损失何时开始回升。"
              : cfg.steps === 0
                ? "适配器尚未更新，输出与冻结基线一致。"
                : "验证使用另外 6 条示范。只改政策天数不会改变损失，分类器不学习期限。"}
          </p>
        </section>
      </div>
      <section className="tr-compare">
        <div className="tr-heading">
          <h2>四种方案，同一批工单</h2>
          <small>答对数量 / 12</small>
        </div>
        <div className="tr-scores" aria-live="polite">
          {modes.map((name, i) => (
            <div key={name}>
              <span>{name}</span>
              <b>
                {r.scores[i]} <small>/ 12</small>
              </b>
              <div>
                <i style={{ width: (r.scores[i] / 12) * 100 + "%" }} />
              </div>
            </div>
          ))}
        </div>
        <p>
          微调后的分流动作正确 {r.behavior} 次。
          {!cfg.available
            ? "组合方案有 " + r.referred + " 单转人工，按未自动解决计分。"
            : "无检索时沿用旧的 7 天，检索可读到当前 " + cfg.days + " 天条款。"}
          点击工单查看分歧。
        </p>
        <div className="tr-ids" role="group" aria-label="评测工单">
          {r.rows.map(({ ticket }, i) => (
            <button
              aria-pressed={i === idx}
              key={ticket.id}
              onClick={() => select(i)}
            >
              {ticket.id}
            </button>
          ))}
        </div>
        <div className="tr-ticket">
          <div className="tr-heading">
            <b>
              {t.id}　
              {t.day === null ? "未提供签收日" : "签收第 " + t.day + " 天"} ·{" "}
              {t.proof ? "有凭证" : "缺凭证"}
            </b>
            <strong>预期　{row.expected}</strong>
          </div>
          <div className="tr-answers">
            {row.answers.map((v, i) => (
              <div key={i}>
                <small>{modes[i]}</small>
                <b data-hit={row.expected === v}>
                  {v} {row.expected === v ? "✓" : "×"}
                </b>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="tr-size" id="size">
        <h2>把秩放回大矩阵里算</h2>
        <p>
          单独估算一个 32 层模型的两个投影，每层均为两个 4096 × 4096
          方阵。滑动秩观察参数量和两字节适配器权重的变化。此处与上方小型分类实验相互独立。
        </p>
        <label className="tr-slider">
          <span>
            投影秩<b>{layerRank}</b>
          </span>
          <input
            type="range"
            min="1"
            max="64"
            aria-label="投影秩"
            value={layerRank}
            onChange={(e) => changeRank(+e.target.value)}
          />
        </label>
        <div className="tr-answers">
          {[
            ["目标层原参数", near.full.toLocaleString("en-US")],
            ["低秩参数", near.trainable.toLocaleString("en-US")],
            ["参数占比", ((100 * near.trainable) / near.full).toFixed(3) + "%"],
            ["权重大小", near.weightsMiB + " MiB"],
          ].map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <b>{v}</b>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
