import { useEffect, useState } from "react";
import { read, save } from "../data";
import * as actions from "../lessons/play";
type Props = { fn: string; buttons: string[] };
export function Practice({ fn, buttons }: Props) {
  const [i, set] = useState(0);
  useEffect(() => {
    const previous = read("lab-" + location.pathname.split("/")[2]);
    const index = buttons.indexOf(previous);
    if (index >= 0) set(index);
  }, [buttons]);
  function change(index: number) {
    set(index);
    save("lab-" + location.pathname.split("/")[2], buttons[index]);
  }
  const run = actions[fn as keyof typeof actions];
  const [note, values] = run(i);
  const base = Math.max(
    1,
    ...buttons.flatMap((_, j) => Object.values(run(j)[1]).map(Math.abs)),
  );
  const percent = Object.keys(values).every((k) => k.includes("%"));
  const denom = percent ? 100 : base;
  return (
    <div className="cr-lab">
      <div className="cr-controls">
        {buttons.map((name, j) => (
          <button key={name} aria-pressed={i === j} onClick={() => change(j)}>
            {name}
          </button>
        ))}
      </div>
      <div className="cr-output" aria-live="polite">
        <Diagram fn={fn} i={i} values={values} note={note} />
        {fn !== "tokens" && fn !== "decode" && <strong>{note}</strong>}
        {Object.entries(values).map(([label, value], k) => (
          <div className="cr-row" key={k}>
            <span>{label}</span>
            <div>
              <i
                style={{
                  width: (100 * Math.abs(value)) / denom + "%",
                  background: value < 0 ? "#ce6440" : "",
                }}
              />
            </div>
            <b>{Number(value.toFixed(3))}</b>
          </div>
        ))}
      </div>
      <div className="cr-steps">
        <small>
          第 {i + 1} / {buttons.length} 组 · 本页模拟
        </small>
        <button onClick={() => change((i + 1) % buttons.length)}>
          {i === buttons.length - 1 ? "回到第一组" : "下一组"} →
        </button>
      </div>
    </div>
  );
}
function Diagram({
  fn,
  i,
  values,
  note,
}: {
  fn: string;
  i: number;
  values: Record<string, number>;
  note: string;
}) {
  const data = Object.values(values);
  if (fn === "vectors") {
    const [a, b] = data;
    return (
      <svg
        viewBox="0 0 328 170"
        className="cr-diagram"
        role="img"
        aria-label="向量朝右更接近退款，朝上更接近物流"
      >
        <path d="M78 14V144H262" className="cr-axis" />
        <path
          d="M78 28A116 116 0 0 1 194 144"
          fill="none"
          stroke="var(--rule)"
          strokeDasharray="3 5"
        />
        <path
          d={`M78 144L${78 + a * 116} ${144 - b * 116}`}
          strokeWidth="3"
          stroke="currentColor"
          key={i}
          className="cr-draw"
          pathLength="1"
        />
        <circle
          cx={78 + a * 116}
          cy={144 - b * 116}
          r="5"
          fill="currentColor"
        />
        <text x="32" y="25">
          物流
        </text>
        <text x="270" y="149">
          退款
        </text>
        <text x={88 + a * 116} y={142 - b * 116}>
          查询
        </text>
      </svg>
    );
  }
  if (fn === "learning") {
    const scale = Math.max(18, ...data);
    return (
      <svg
        className="cr-diagram"
        viewBox="0 0 328 145"
        role="img"
        aria-label="五次测量的损失曲线"
      >
        <path className="cr-axis" d="M30 12V117H308" />
        <polyline
          points={data
            .map((v, j) => [32 + j * 66, 116 - (v / scale) * 92].join(","))
            .join(" ")}
          key={i}
          stroke="currentColor"
          strokeWidth="2.8"
          pathLength="1"
          fill="none"
          className="cr-draw"
        />
        {data.map((v, j) => (
          <g key={j}>
            <circle
              cx={32 + j * 66}
              cy={116 - (v / scale) * 92}
              r="4"
              fill="currentColor"
            />
            <text x={28 + j * 66} y={137}>
              {j}
            </text>
          </g>
        ))}
      </svg>
    );
  }
  if (fn === "attention" || fn === "qkv" || fn === "heads") {
    const weights = fn === "heads" ? [data[1], 100 - data[1]] : data;
    const names =
      fn === "qkv"
        ? ["运费", "时效"]
        : fn === "heads"
          ? i === 1
            ? ["小李", "小王"]
            : ["小王", "小李"]
          : ["音箱", "桌子"];
    return (
      <svg
        className="cr-diagram"
        viewBox="0 0 328 128"
        role="img"
        aria-label="连线粗细随注意力权重变化"
      >
        {weights.map((v, j) => (
          <g key={j}>
            <path
              d={`M94 64 C162 64 166 ${29 + j * 70} 235 ${29 + j * 70}`}
              strokeWidth={1 + v * 0.15}
              stroke="currentColor"
              strokeOpacity={0.35 + v * 0.006}
              fill="none"
              strokeLinecap="round"
            />
            <text x="254" y={34 + j * 70}>
              {names[j]}
            </text>
          </g>
        ))}
        <text x="16" y="68">
          {fn === "heads" ? "位置头" : fn === "qkv" ? "查询 Q" : "代词 它"}
        </text>
      </svg>
    );
  }
  if (fn === "blocks") {
    const words = Object.keys(values);
    return (
      <svg
        className="cr-diagram"
        viewBox="0 0 328 164"
        role="img"
        aria-label="每一行展示当前位置可见的词"
      >
        {words.map((word, j) => (
          <g key={word}>
            <text x="35" y={53 + j * 31}>
              {word}
            </text>
            <text x={100 + j * 53} y="21">
              {word}
            </text>
            {words.map((key, k) => (
              <rect
                key={key}
                x={93 + k * 53}
                y={34 + j * 31}
                rx="3"
                width="43"
                height="26"
                fill={k < data[j] ? "currentColor" : "var(--fine)"}
              />
            ))}
          </g>
        ))}
      </svg>
    );
  }
  if (fn === "tokens" || fn === "decode")
    return (
      <div className="cr-pieces" key={i}>
        {note.split(" · ").map((t, j) => (
          <span style={{ animationDelay: j * 75 + "ms" }} key={j}>
            {t}
          </span>
        ))}
      </div>
    );
  return null;
}
