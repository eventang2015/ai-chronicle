import { useEffect, useState } from "react";
import { demos } from "../demos";
import {
  attention,
  qkv,
  learning,
  embedding,
  cache,
  hnsw,
} from "../principles";
import { read, save } from "../data";

const fmt = (n: number) => +n.toFixed(3);
function Bar({
  name,
  value,
  max = 1,
}: {
  name: string;
  value: number;
  max?: number;
}) {
  return (
    <div className="xp-bar">
      <span>{name}</span>
      <span>
        <i style={{ width: (value / max) * 100 + "%" }} />
      </span>
      <b>{fmt(value)}</b>
    </div>
  );
}
function Output({ id, x }: { id: string; x: number }) {
  switch (id) {
    case "embedding": {
      const { v, cosine, distance } = embedding(x);
      const a = 150 + 120 * v[0],
        b = 156 - 120 * v[1];
      return (
        <>
          <svg
            viewBox="0 0 300 184"
            role="img"
            aria-label={"两向量夹角 " + x + " 度"}
          >
            <path
              d="M30 156 A120 120 0 0 1 270 156 M150 20V168M20 156H280"
              stroke="var(--rule)"
              fill="none"
            />
            <line
              x1="270"
              y1="156"
              x2={a}
              y2={b}
              stroke="currentColor"
              strokeDasharray="4 4"
            />
            <path
              d="M150 156H270l-9 -5m9 5l-9 5"
              fill="none"
              stroke="var(--blue)"
              strokeWidth="3"
            />
            <path
              d="M150 156H270l-9 -5m9 5l-9 5"
              transform={"rotate(" + -x + " 150 156)"}
              fill="none"
              stroke="#d47731"
              strokeWidth="3"
            />
          </svg>
          <strong>
            余弦 {fmt(cosine)}　·　距离 {fmt(distance)}
          </strong>
          <p>
            旋转后的坐标 [{fmt(v[0])}, {fmt(v[1])}]
          </p>
        </>
      );
    }
    case "hnsw": {
      const r = hnsw(x),
        names = ["A", "B", "C", "D", "E", "F"];
      return (
        <>
          <svg
            viewBox="0 0 310 168"
            role="img"
            aria-label="B 到 C、D 两个分支，C 连 E，D 连 F"
          >
            <path
              d="M24 86 L98 86 L179 39 H274 M98 86 L179 128 H274"
              stroke="var(--rule)"
              fill="none"
              strokeWidth="2"
            />
            {[
              [24, 86, 0],
              [98, 86, 3],
              [179, 39, 6],
              [179, 128, 5],
              [274, 39, 9],
              [274, 128, 10],
            ].map(([u, v, n], i) => (
              <g key={i}>
                <circle
                  cx={u}
                  cy={v}
                  r={22}
                  fill={r.expanded.includes(i) ? "var(--solid)" : "var(--bg)"}
                  stroke={r.seen.includes(i) ? "var(--blue)" : "var(--rule)"}
                  strokeWidth={r.best === i ? 4 : 1}
                />
                <text
                  textAnchor="middle"
                  x={u}
                  y={v + 5}
                  fontSize="14"
                  fill={r.expanded.includes(i) ? "white" : "currentColor"}
                >
                  {names[i]}·{n}
                </text>
              </g>
            ))}
          </svg>
          <strong>
            最近点 {names[r.best]}　·　距离 {r.distance}
          </strong>
          <p>
            蓝底为已展开，粗圈为当前最近。展开顺序为{" "}
            {r.expanded.map((i) => names[i]).join(" → ")}。
          </p>
        </>
      );
    }
    case "cache": {
      const r = cache(x);
      return (
        <>
          <Bar name="单路 MiB" value={r.MiB} max={8192} />
          <Bar name="四路 MiB" value={r.MiB * 4} max={8192} />
          <strong>每个 Token {r.perToken / 1024} KiB</strong>
          <p>
            2 × 32 × 8 × 128 × 2 × {x} 字节，单路约 {fmt(r.MiB / 1024)} GiB。
          </p>
        </>
      );
    }
    case "learning": {
      const r = learning(x);
      return (
        <>
          <Bar name="原损失" value={r.loss} max={10} />
          <Bar name="新损失" value={r.after} max={10} />
          <strong>
            新权重 = 1 − {x} × (−4) = {fmt(r.next)}
          </strong>
          <p>
            新预测 {fmt(2 * r.next)}，目标 4。
            {r.after < 2
              ? "损失下降。"
              : r.after === 2
                ? "损失未变。"
                : "步子过大，损失上升。"}
          </p>
        </>
      );
    }
    default: {
      const a = id === "qkv",
        r = a ? qkv(x) : attention(x);
      const values = a ? [x, 2] : [1, 0.3, 0];
      return (
        <>
          {r.weights.map((w, i) => (
            <Bar
              key={i}
              name={(a ? ["书一", "书二"] : ["卡", "会员", "拿到"])[i]}
              value={w}
            />
          ))}
          <strong>加权结果 {fmt(r.output)}</strong>
          <p>
            {r.weights.map((w, i) => fmt(w) + " × " + values[i]).join(" + ")}
            。显示值取三位小数。
          </p>
        </>
      );
    }
  }
}
export function Explorer({ id }: { id: string }) {
  const d = demos.find((t) => t.id === id)!;
  const [x, set] = useState(d.start);
  useEffect(() => {
    const previous = read("sim-/principles/" + id + "/");
    const saved = Number(previous.split(" ").at(-1));
    if (
      previous &&
      saved >= d.min &&
      saved <= d.max &&
      Math.abs(
        (saved - d.min) / d.step - Math.round((saved - d.min) / d.step),
      ) < 1e-6
    )
      set(saved);
  }, [id]);
  function change(n: number) {
    set(n);
    save("sim-/principles/" + id + "/", d.label + " " + n);
  }
  return (
    <div className="xp-panel">
      <div className="xp-controls">
        <label htmlFor="slider">
          {d.label}
          <b>{x}</b>
        </label>
        <input
          type="range"
          id="slider"
          min={d.min}
          max={d.max}
          step={d.step}
          value={x}
          onChange={(e) => change(e.target.valueAsNumber)}
        />
        <div>
          {[d.min, d.start, d.max].map((n) => (
            <button key={n} onClick={() => change(n)}>
              {n === d.start ? "重置" : n}
            </button>
          ))}
        </div>
        <p>{d.tryIt}</p>
      </div>
      <div className="xp-output" aria-live="polite">
        <Output id={id} x={x} />
      </div>
    </div>
  );
}
