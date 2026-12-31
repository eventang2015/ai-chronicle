import { useState } from "react";
import {
  view,
  views,
  canCommit,
  breaks,
  restore,
  type View,
  type Fault,
} from "../continuity";
import "../styles/continuity.css";

export function ContinuityLab() {
  const [v, set] = useState<View>(views[2][1]);
  const [fault, choose] = useState<Fault>("回执丢失");
  const [unsafe, swap] = useState(false);
  const [valid, protect] = useState(true);
  const [writer, write] = useState(false);
  const [step, seek] = useState(4);
  const r = view(v),
    task = restore(fault, unsafe, valid);
  const last = task.log.length - 1,
    pos = Math.min(step, last),
    current = task.log[pos];
  function update(p: Partial<View>) {
    set({ ...v, ...p });
    write(false);
  }
  return (
    <>
      <div className="cy-tabs" role="group" aria-label="记忆场景">
        {views.map(([name, x]) => (
          <button
            key={name}
            aria-pressed={
              x.day === v.day && x.known === v.known && x.revoked === v.revoked
            }
            onClick={() => update(x)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="cy-board">
        <div className="cy-input">
          <div className="cy-line">
            <b>历史查询</b>
            <small>客户 U · 默认时段</small>
          </div>
          {(
            [
              ["day", "要查询的业务日期"],
              ["known", "系统已知信息截至"],
            ] as const
          ).map(([key, title]) => (
            <label key={key} className="cy-range">
              <span>
                {title}
                <b>第 {v[key]} 天</b>
              </span>
              <input
                type="range"
                min="2"
                max="6"
                value={v[key]}
                onChange={(e) => update({ [key]: +e.target.value })}
              />
            </label>
          ))}
          <label className="cy-check">
            <input
              type="checkbox"
              checked={v.revoked}
              onChange={(e) => update({ revoked: e.target.checked })}
            />
            现在已撤回长期偏好
          </label>
        </div>
        <div className="cy-records">
          <div className="cy-line">
            <b>偏好版本</b>
            <small>高亮为命中的有效区间</small>
          </div>
          <div className="cy-calendar">
            <div className="cy-days">
              <small>生效日</small>
              {[1, 2, 3, 4, 5, 6].map((d) => (
                <span key={d} className={v.day === d ? "cy-mark" : ""}>
                  {d}
                </span>
              ))}
            </div>
            {r.candidates.map((f) => (
              <div key={f.id} className="cy-days">
                <small>{f.id}</small>
                <span
                  className={f === r.chosen ? "cy-block cy-active" : "cy-block"}
                  style={{
                    gridColumn:
                      f.valid[0] + 1 + " / " + Math.min(8, f.valid[1] + 1),
                  }}
                >
                  {f.value}
                </span>
              </div>
            ))}
            {v.revoked && (
              <p className="cy-hidden">
                默认偏好已停用，历史查询也不再显示旧值。
              </p>
            )}
          </div>
          <div className="cy-stats" aria-live="polite">
            <div>
              <small>A 单 · 单独确认</small>
              <b>{r.ticket}</b>
            </div>
            <div>
              <small>B 单 · 默认建议</small>
              <b>{r.suggestion}</b>
            </div>
          </div>
          <p>{r.reason}</p>
        </div>
      </div>
      <div className="cy-writer">
        <div>
          <b>旧的提取任务现在才返回</b>
          <p>
            任务读取的是第 1 版，当前为第 {r.version} 版。模拟提交同一个字段。
          </p>
        </div>
        <button onClick={() => write(true)}>尝试写回</button>
        {writer && (
          <p role="status">
            {canCommit(v, 1)
              ? "版本一致，允许检查内容。本例是重复值，无需写入。"
              : v.revoked
                ? "拒绝写入。来源已经撤回，不能从旧摘要恢复偏好。"
                : "版本冲突。丢弃旧候选，按新证据重新判断。"}
          </p>
        )}
      </div>
      <section id="resume">
        <h2>进程重启，会多约一次吗？</h2>
        <p>
          独立演练 A
          单已确认的下午预约。切换中断位置，逐步查看工作进程知道什么，以及预约方实际创建了几张单。
        </p>
        <div className="cy-tabs" role="group" aria-label="中断场景">
          {breaks.map((name) => (
            <button
              key={name}
              aria-pressed={fault === name}
              onClick={() => {
                choose(name);
                protect(true);
                swap(false);
                seek(4);
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="cy-board">
          <div className="cy-input">
            <div className="cy-line">
              <b>恢复策略</b>
              <small>原操作 A-01</small>
            </div>
            <label className="cy-check">
              <input
                type="checkbox"
                checked={unsafe}
                disabled={fault === "已存回执"}
                onChange={(e) => {
                  swap(e.target.checked);
                  seek(4);
                }}
              />
              错误示范 · 换新操作号重发
            </label>
            {fault === "投递之前" && (
              <label className="cy-check">
                <input
                  type="checkbox"
                  checked={valid}
                  disabled={unsafe}
                  onChange={(e) => {
                    protect(e.target.checked);
                    seek(4);
                  }}
                />
                原号仍有去重保证
              </label>
            )}
            <div className="cy-stats" aria-live="polite">
              <div>
                <small>实际预约</small>
                <b>{current.count} 张</b>
              </div>
              <div>
                <small>本地回执</small>
                <b>{current.saved ? "已保存" : "未保存"}</b>
              </div>
            </div>
            <b className="cy-status">
              {pos === last ? task.outcome : "执行中 · " + current.step}
            </b>
            <p>
              实际数量来自模拟服务的全局视角。查询超时时，恢复进程看不到这个数字。
            </p>
          </div>
          <div className="cy-records">
            <div className="cy-line">
              <b>任务事件</b>
              <small>点击步骤查看快照</small>
            </div>
            <ol className="cy-log">
              {task.log.map((item, i) => (
                <li key={i}>
                  <button aria-pressed={i === pos} onClick={() => seek(i)}>
                    <span>0{i + 1}</span>
                    <div>
                      <b>{item.step}</b>
                      <p>{item.note}</p>
                    </div>
                  </button>
                </li>
              ))}
            </ol>
            <div className="cy-line cy-nav">
              <button disabled={pos === 0} onClick={() => seek(pos - 1)}>
                ← 上一步
              </button>
              <small>
                {pos + 1} / {task.log.length}
              </small>
              <button disabled={pos === last} onClick={() => seek(pos + 1)}>
                下一步 →
              </button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
