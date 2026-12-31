import { useState } from "react";
import { replay, type Scenario } from "../usageReplay";
const modes = [
  ["normal", "正常预览", 6000],
  ["low", "仅剩 512", 512],
  ["fallback", "首片前降级", 6000],
  ["cut", "中途断流", 6000],
] as const;
const num = (n: number) => n.toLocaleString("en-US");
export function UnifiedLab() {
  const [mode, set] = useState<Scenario>("normal");
  const [limit, budget] = useState(6000);
  const [completion, change] = useState(20);
  const { charged, nanos, reserved, remaining, blocked, rows } = replay(
    mode,
    limit,
    completion,
  );
  const last = rows[rows.length - 1];
  return (
    <section className="ug-lab" aria-label="售后预览用量回放">
      <div className="ug-top">
        <span>A 店　/　音箱破损退换</span>
        <span>TRAINING-36</span>
      </div>
      <div className="ug-modes">
        {modes.map(([key, name, n]) => (
          <button
            key={key}
            aria-pressed={mode === key}
            onClick={() => {
              set(key);
              budget(n);
              change(20);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="ug-controls">
        <label>
          今日可用额度 <b>{num(limit)} Token</b>
          <input
            type="range"
            min={0}
            max={8000}
            value={limit}
            onChange={(e) => budget(+e.target.value)}
          />
        </label>
        <label>
          生成输出长度 <b>{completion} Token</b>
          <input
            type="range"
            min={1}
            max={96}
            value={completion}
            disabled={mode === "cut" || blocked}
            onChange={(e) => change(+e.target.value)}
          />
        </label>
      </div>
      <div className="ug-results" aria-live="polite">
        <div className="ug-summary">
          <div>
            实耗 Token<strong>{num(charged)}</strong>
          </div>
          <div>
            待核对预留<strong>{num(reserved)}</strong>
          </div>
          <div>
            剩余额度<strong>{num(remaining)}</strong>
          </div>
          <div>
            已结算 · nano<strong>{num(nanos)}</strong>
          </div>
        </div>
        <ol className="ug-flow">
          {rows.map((r, i) => (
            <li key={r.name}>
              <div>
                <small>0{i + 1}</small> <b>{r.name}</b>
              </div>
              <span>
                余额 {num(r.before)} · 需 {num(r.need)}
              </span>
              <span>{r.detail}</span>
              <span className={r.status === "已结算" ? "" : "ug-warn"}>
                {r.cost ? num(r.cost) + " nano" : r.status}
              </span>
            </li>
          ))}
        </ol>
        <p>
          {blocked
            ? last.name +
              " 还差 " +
              num(last.need - last.before) +
              " Token 才能准入。已经完成的调用照常结算。"
            : mode === "cut"
              ? "片段已经显示，停止输出。缺少尾帧用量，暂时保留 2,048 Token，等待核对。"
              : mode === "fallback"
                ? "0.5B 在首片前失败，未返回用量。1.5B 重新申请额度，按本次成功预览的用量模拟接管。"
                : "把额度调到 3,096，再增加 1 Token。重排要先预留 3,072，完成后仅占用 220。"}{" "}
        </p>
      </div>
    </section>
  );
}
