import { useState } from "react";
import {
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  Check,
  ArrowUpRight,
} from "lucide-react";
import {
  scenarios,
  run,
  type Scenario,
  type Decision,
  type Recovery,
} from "../agent-case";
import { at, url } from "../data";
import "../styles/case.css";

export function AgentCase() {
  const [scenario, change] = useState<Scenario>("lost");
  const [step, seek] = useState(0);
  const [decision, choose] = useState<Decision>("approve");
  const [recovery, resolve] = useState<Recovery>("query");
  const frames = run(scenario, decision, recovery);
  const f = frames[step];
  const ended = f.phase === "done" || f.phase === "stop";
  function reset(s: Scenario) {
    change(s);
    choose("approve");
    resolve("query");
    seek(0);
  }
  const number = (n: number) => String(n + 1).padStart(2, "0");
  return (
    <div className="case">
      <div className="case-picks" role="group" aria-label="选择业务场景">
        {scenarios.map(([id, title], i) => (
          <button
            key={id}
            aria-pressed={scenario === id}
            onClick={() => reset(id)}
          >
            <small>{number(i)}</small>
            {title}
          </button>
        ))}
      </div>
      <div className="case-board">
        <div className="case-progress">
          <div className="case-label">
            执行记录 <small>RUN / O17</small>
          </div>
          <ol>
            {frames.slice(0, step + 1).map((entry, i) => (
              <li key={i}>
                <button
                  aria-current={step === i ? "step" : undefined}
                  onClick={() => seek(i)}
                >
                  <span>{step === i ? number(i) : <Check size={15} />}</span>
                  {entry.state}
                </button>
              </li>
            ))}
          </ol>
        </div>
        <div className="case-work">
          <div className="case-label">
            <span>
              STEP {number(step)}　/　{f.state}
            </span>
            <button onClick={() => reset(scenario)}>
              <RotateCcw size={14} />
              重置
            </button>
          </div>
          <div aria-live="polite" aria-atomic="true">
            <h2>{f.title}</h2>
            <p>{f.detail}</p>
            <div className="case-evidence">{f.evidence}</div>
          </div>
          <dl aria-label="模拟订单库快照">
            {[
              ["生效地址", f.address],
              ["订单版本", "v" + f.version],
              ["提交请求", f.attempts + " 次"],
              ["实际改址", f.writes + " 次"],
            ].map(([name, val]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{val}</dd>
              </div>
            ))}
          </dl>
          <div className="case-actions">
            <button
              aria-label="上一步"
              disabled={!step}
              onClick={() => seek(step - 1)}
            >
              <ArrowLeft size={18} />
              上一步
            </button>
            {ended ? (
              <button className="primary" onClick={() => reset(scenario)}>
                再演练一次
                <RotateCcw size={16} />
              </button>
            ) : f.phase === "approve" ? (
              <>
                <button
                  onClick={() => {
                    choose("reject");
                    seek(step + 1);
                  }}
                >
                  拒绝改址
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    choose("approve");
                    seek(step + 1);
                  }}
                >
                  确认改址
                  <ArrowRight size={17} />
                </button>
              </>
            ) : f.phase === "unknown" && scenario === "lost" ? (
              <>
                <button
                  onClick={() => {
                    resolve("retry");
                    seek(step + 1);
                  }}
                >
                  同号重投
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    resolve("query");
                    seek(step + 1);
                  }}
                >
                  查询原回执
                  <ArrowRight size={17} />
                </button>
              </>
            ) : (
              <button className="primary" onClick={() => seek(step + 1)}>
                {f.phase === "unknown" ? "模拟接管" : "下一步"}
                <ArrowRight size={17} />
              </button>
            )}
          </div>
          <a className="case-deep" href={url(f.topic) + "?path=production"}>
            本步原理 · {at(f.topic).cn}
            <ArrowUpRight size={16} />
          </a>
        </div>
      </div>
    </div>
  );
}
