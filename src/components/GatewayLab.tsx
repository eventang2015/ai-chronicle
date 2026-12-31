import { useState } from "react";
import { policies, faults, replay } from "../gateway";
export function GatewayLab() {
  const [mode, route] = useState(0),
    [fault, setFault] = useState(2),
    [n, size] = useState(3),
    [id, select] = useState(1);
  const jobs = replay(n, mode, fault),
    selected = jobs[id - 1] ?? jobs[0];
  const segments = jobs.flatMap((j) =>
    j.segments.map((s) => ({ ...s, id: j.id })),
  );
  const max = Math.max(
    2000,
    Math.ceil(Math.max(...segments.map((s) => s.end)) / 1000) * 1000,
  );
  return (
    <section className="gw-demo" aria-label="网关调度模拟">
      <div className="gw-settings">
        <fieldset>
          <legend>路由偏好</legend>
          {policies.map((v, i) => (
            <button key={v} aria-pressed={i === mode} onClick={() => route(i)}>
              {v}
            </button>
          ))}
        </fieldset>
        <fieldset>
          <legend>0.5B 状态</legend>
          {faults.map((v, i) => (
            <button
              key={v}
              aria-pressed={i === fault}
              onClick={() => setFault(i)}
            >
              {v.replace("小模型", "")}
            </button>
          ))}
        </fieldset>
        <label>
          同时到达 <b>{n} 个请求</b>
          <input
            type="range"
            min="1"
            max="10"
            value={n}
            onChange={(e) => {
              size(+e.target.value);
              select(1);
            }}
          />
        </label>
      </div>
      <div className="gw-chart">
        <div className="gw-axis">
          <span>0 秒</span>
          <span>{max / 2000} 秒</span>
          <span>{max / 1000} 秒</span>
        </div>
        {["0.5B", "1.5B"].map((m, l) => (
          <div className="gw-lane" key={m}>
            <b>{m}</b>
            <div>
              {segments
                .filter((s) => s.lane === l)
                .map((s) => (
                  <i
                    key={s.id}
                    data-fault={s.error}
                    data-active={selected.id === s.id}
                    style={{
                      left: (s.start / max) * 100 + "%",
                      width: ((s.end - s.start) / max) * 100 + "%",
                    }}
                  >
                    {(s.end - s.start) / max > 0.1 ? "#" + s.id : ""}
                  </i>
                ))}
            </div>
          </div>
        ))}
        <small>蓝色为正常生成，橙色为故障。下方选择请求查看每次尝试。</small>
      </div>
      <div className="gw-requests">
        {jobs.map((j) => (
          <button
            key={j.id}
            aria-pressed={j.id === selected.id}
            onClick={() => select(j.id)}
          >
            #{j.id} · {j.status}
          </button>
        ))}
      </div>
      <div className="ad-step" aria-live="polite">
        <b>
          请求 #{selected.id}　/　{selected.attempt} 次尝试　/　
          {selected.first === null
            ? "未发正文"
            : "首片 " + selected.first + " ms"}
        </b>
        <p>{selected.detail}</p>
        {selected.segments.map((s) => (
          <small key={s.lane}>
            {s.start} – {s.end} ms　{s.label}
          </small>
        ))}
      </div>
    </section>
  );
}
