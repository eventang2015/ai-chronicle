import { useState } from "react";
import { defaults, scenarios, replay, type Config } from "../platform";
import "../styles/platform.css";
export function PlatformLab() {
  const [cfg, set] = useState<Config>(defaults),
    [index, select] = useState<number | null>(null);
  function change(patch: Partial<Config>) {
    set({ ...cfg, ...patch });
    select(null);
  }
  const frames = replay(cfg),
    last = frames.length - 1,
    i = index ?? last,
    f = frames[i];
  return (
    <>
      <div className="pf-tabs" aria-label="预设场景">
        {scenarios.map((s) => (
          <button
            key={s.name}
            onClick={() => change(s.config)}
            aria-pressed={JSON.stringify(cfg) === JSON.stringify(s.config)}
          >
            {s.name}
          </button>
        ))}
      </div>
      <div className="pf-layout">
        <div className="pf-settings">
          <div className="pf-line">
            <strong>工单条件</strong>
            <small>T1 · case-27</small>
          </div>
          <label>
            所属租户
            <select
              value={cfg.tenant}
              onChange={(e) =>
                change({
                  tenant: e.target.value as Config["tenant"],
                  publish: false,
                })
              }
            >
              <option value="A">门店 A · u1</option>
              <option value="B">门店 B · u2</option>
            </select>
          </label>
          <label className="pf-budget">
            <span>
              初始额度 <b>{cfg.credits} 点</b>
            </span>
            <input
              type="range"
              min="0"
              max="40"
              value={cfg.credits}
              onChange={(e) => change({ credits: e.target.valueAsNumber })}
            />
          </label>
          <div className="pf-flags">
            {(
              [
                ["publish", "排队时 A 发布第 8 版"],
                ["revoke", "领取前撤销坐席权限"],
                ["backup", "主模型不可用"],
                ["duplicate", "提交后丢失消息确认"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="pf-check">
                <input
                  type="checkbox"
                  checked={cfg[k]}
                  disabled={k === "publish" && cfg.tenant === "B"}
                  onChange={(e) => change({ [k]: e.target.checked })}
                />
                {label}
              </label>
            ))}
          </div>
        </div>
        <div className="pf-trace">
          <div className="pf-line">
            <strong>工单轨迹</strong>
            <small>选择节点查看快照</small>
          </div>
          <div className="pf-steps">
            {frames.map((r, n) => (
              <button
                key={r.stage}
                aria-pressed={n === i}
                onClick={() => select(n)}
              >
                <span>0{n + 1}</span>
                {r.stage}
              </button>
            ))}
          </div>
          <div aria-live="polite" aria-atomic="true">
            <div className="pf-event">
              <div className="pf-line">
                <b>{f.service}</b>
                <strong>{f.state}</strong>
              </div>
              <p>{f.detail}</p>
              <div className="pf-line">
                <small>
                  活动版本 v{f.active}　·　已读手册 {f.doc}
                </small>
                <a href={"/technology/" + f.topic + "/"}>原理 ↗</a>
              </div>
            </div>
            <div className="pf-metrics">
              {["可用", "冻结", "消费", "投递", "账单"].map((s, n) => (
                <div key={s}>
                  <small>{s}</small>
                  <b>
                    {[f.available, f.held, f.spent, f.deliveries, f.entries][n]}
                  </b>
                </div>
              ))}
            </div>
          </div>
          <div className="pf-bar" aria-hidden="true">
            {[f.available, f.held, f.spent].map((v, n) => (
              <span
                key={n}
                style={{ width: (100 * v) / (cfg.credits || 1) + "%" }}
              />
            ))}
          </div>
          <div className="pf-line pf-actions">
            <button disabled={!i} onClick={() => select(i - 1)}>
              ← 上一步
            </button>
            <button onClick={() => select(i === last ? 0 : i + 1)}>
              {i === last ? "从头查看 ↺" : "下一步 →"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
