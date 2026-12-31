import { useState } from "react";
import { blocks, cases, trace } from "../project";
import {
  Globe,
  Database,
  Send,
  Layers,
  Cpu,
  ClipboardCheck,
  ArrowRight,
  ArrowLeft,
  ArrowDown,
} from "lucide-react";
import "../styles/project.css";
const icons = [Globe, Database, Send, Layers, Cpu, ClipboardCheck];
export function ProjectLab() {
  const [idx, choose] = useState(1),
    [step, seek] = useState(0),
    [inspect, focus] = useState<number | null>(null);
  const scenario = cases[idx],
    frames = trace(scenario),
    frame = frames[step],
    last = frames.length - 1;
  const active = inspect ?? frame.block,
    block = blocks[active];
  function go(n: number) {
    seek(n);
    focus(null);
  }
  return (
    <>
      <div className="ad-tabs">
        {cases.map((c, i) => (
          <button
            key={c.name}
            onClick={() => {
              choose(i);
              go(0);
            }}
            aria-pressed={idx === i}
          >
            {c.name}
          </button>
        ))}
      </div>
      <div className="ad-console">
        <div className="ad-system">
          <div className="ad-row">
            <strong>系统架构</strong>
            <small>选组件查看职责与源码</small>
          </div>
          <div className="ad-map">
            {blocks.map((b, i) => {
              const Icon = icons[i],
                Arrow = i < 2 ? ArrowRight : i === 2 ? ArrowDown : ArrowLeft;
              return (
                <div className="ad-node" key={b.title}>
                  <button aria-pressed={i === active} onClick={() => focus(i)}>
                    <Icon size={22} />
                    <b>{b.title}</b>
                    <span>{b.label}</span>
                  </button>
                  {i < 5 && <Arrow aria-hidden size={18} />}
                </div>
              );
            })}
          </div>
          <div className="ad-explain">
            <div className="ad-row">
              <b>{block.title}</b>
              <a href={"#code-" + block.file}>查看源码 ↘</a>
            </div>
            <p>{block.detail}</p>
            <a href={"/technology/" + block.topic + "/"}>阅读对应章节 ↗</a>
          </div>
        </div>
        <div className="ad-view">
          <div className="ad-row">
            <strong>
              {scenario.ticket} · {scenario.subject}
            </strong>
            <small>门店 A　/　r9</small>
          </div>
          <div className="ad-step">
            <div className="ad-row">
              <small>
                步骤 {step + 1} / {frames.length}　·　{frame.label}
              </small>
              <b>{frame.state}</b>
            </div>
            <p aria-live="polite">{frame.message}</p>
            <div className="ad-track">
              {frames.map((f, i) => (
                <button
                  key={i}
                  aria-label={i + 1 + " " + f.label}
                  aria-current={step === i ? "step" : undefined}
                  onClick={() => go(i)}
                  className={i <= step ? "past" : ""}
                >
                  <span />
                </button>
              ))}
            </div>
            <div className="ad-row">
              <button disabled={!step} onClick={() => go(step - 1)}>
                ← 上一步
              </button>
              {step < last && (
                <button onClick={() => go(last)}>查看结果</button>
              )}
              <button onClick={() => go(step === last ? 0 : step + 1)}>
                {step === last ? "从头重放 ↺" : "下一步 →"}
              </button>
            </div>
          </div>
          <div className="ad-metrics">
            {["可用", "冻结", "消费", "尝试"].map((n, i) => (
              <div key={n}>
                <small>{n}</small>
                <b>
                  {[frame.available, frame.held, frame.spent, frame.attempt][i]}
                </b>
              </div>
            ))}
          </div>
          <div className="ad-result">
            <small>草稿</small>
            <p>
              {frame.draft ??
                (frame.state === "failed"
                  ? "生成失败，未产生草稿"
                  : "尚未生成")}
            </p>
            <small>审计事件</small>
            <p>{frame.events.join(" → ") || "等待提交"}</p>
          </div>
        </div>
      </div>
    </>
  );
}
