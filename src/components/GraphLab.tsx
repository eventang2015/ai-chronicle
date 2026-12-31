import { useState } from "react";
import {
  begin,
  step,
  example,
  type Action,
  type Engine,
  type Scenario,
} from "../graphReplay";
const stages = {
  first: "首个查询",
  second: "补齐事实",
  retrieve: "检索制度",
  compose: "生成草稿",
  review: "等待主管",
  approved: "批准待写入",
  lost: "写入后失联",
  done: "已完成",
  blocked: "停止申请",
  rejected: "主管拒绝",
};
const cases = [
  ["damage", "破损售后"],
  ["track", "物流查询"],
  ["moving", "包裹在途"],
  ["empty", "缺少证据"],
] as const;
export function GraphLab() {
  const [s, set] = useState(example);
  const act = (a: Action) => set((p) => step(p, a));
  const graph = s.engine === "graph",
    track = s.scenario === "track";
  function choose(engine: Engine, c: Scenario) {
    set(begin(engine, !(engine === "graph") && c === "empty" ? "damage" : c));
  }
  const review = s.stage === "review",
    lost = s.stage === "lost",
    terminal = ["blocked", "done", "rejected"].includes(s.stage);
  const nodes = graph
    ? ["订单与物流", "知识检索", "生成草稿", "人工审批", "登记申请"]
    : ["订单与物流", "人工审批", "登记申请"];
  const at = ["first", "second"].includes(s.stage)
    ? 0
    : s.stage === "retrieve"
      ? 1
      : s.stage === "compose"
        ? 2
        : review || s.stage === "rejected"
          ? nodes.length - 2
          : s.stage === "blocked"
            ? s.scenario === "empty"
              ? 1
              : 0
            : track
              ? 0
              : nodes.length - 1;
  return (
    <div className="gl-lab">
      <div className="gl-tabs" role="group" aria-label="选择引擎">
        <button
          aria-pressed={graph}
          onClick={() => choose("graph", s.scenario)}
        >
          LangGraph
        </button>
        <button
          aria-pressed={!graph}
          onClick={() => choose("manual", s.scenario)}
        >
          手写状态机
        </button>
        <button onClick={() => choose(s.engine, s.scenario)}>从头执行 ↺</button>
      </div>
      <div className="gl-cases">
        {cases.map(([id, label]) => (
          <button
            key={id}
            aria-pressed={s.scenario === id}
            disabled={!graph && id === "empty"}
            onClick={() => choose(s.engine, id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="gl-path">
        {nodes.map((n, i) => (
          <span
            key={n}
            data-state={i === at ? "here" : i < at ? "past" : "future"}
          >
            <b>0{i + 1}</b> {n}
          </span>
        ))}
      </div>
      <div className="gl-grid">
        <div className="gl-state" aria-live="polite">
          <small>
            {track ? "B 店" : "A 店"}　/　
            {s.scenario === "moving" ? "O101" : "O100"}　·　{s.mode}
          </small>
          <h3>{stages[s.stage]}</h3>
          {s.stage === "first" && (
            <p>宿主发现三个工具。模型只能在订单和物流两项只读操作中选择。</p>
          )}
          {s.stage === "second" && (
            <p>首个事实已保存。剩余的查询由宿主策略执行。</p>
          )}
          {s.stage === "retrieve" && (
            <p>已签收。按提交时绑定的版本检索破损制度。</p>
          )}
          {s.stage === "compose" && (
            <p>证据命中 A 店 returns.md 第 5 行，交给网关生成内部草稿。</p>
          )}
          {review && graph && (
            <>
              <p>
                您好，请您提供外包装破损的照片以及购买凭证，以便我们核实商品损坏情况。
              </p>
              <small>引用　returns.md #1 · L5</small>
            </>
          )}
          {review && !graph && (
            <p>
              商品和物流保存在业务行。手写流程直接进入审批，跳过检索与生成。
            </p>
          )}
          {review && s.rebuilt && (
            <p>
              {graph
                ? "新 Worker 沿原线程恢复等待，草稿和证据未变。"
                : "新 Worker 从业务行读到待审状态。"}
            </p>
          )}
          {s.stage === "approved" && (
            <p>
              主管已经授权，业务表还没有申请。选择正常写入，或在工具提交后丢掉确认。
            </p>
          )}
          {lost && (
            <p>
              数据库已有一条申请。
              {graph
                ? "检查点仍指向 apply。用 null 继续未完成节点，无需再发审批决定。"
                : "原租约到期后，再次领取已批准的任务。"}
            </p>
          )}
          {s.stage === "done" && (
            <p>
              {track
                ? "事实齐全，纯查询直接结束。"
                : s.attempts === 2
                  ? "工具调用两次，唯一键复用原回执。"
                  : "登记成功，售后申请与回执已核对。"}
            </p>
          )}
          {s.stage === "blocked" && (
            <p>
              {s.scenario === "empty"
                ? "未找到可用制度，停止生成并转人工核查。"
                : "包裹仍在运输中，不满足签收后申请条件。"}
            </p>
          )}
          {s.stage === "rejected" && <p>流程结束，未调用写工具。</p>}
          <div className="gl-actions">
            {review ? (
              <>
                <button onClick={() => act("approve")}>主管通过</button>
                <button onClick={() => act("reject")}>拒绝</button>
                <button disabled={s.rebuilt} onClick={() => act("restart")}>
                  重建 Worker
                </button>
              </>
            ) : terminal ? (
              <button onClick={() => choose(s.engine, s.scenario)}>
                再试一次
              </button>
            ) : (
              <button onClick={() => act("next")}>
                {lost
                  ? "接管并重试"
                  : s.stage === "approved"
                    ? "正常写入"
                    : "执行下一步"}
              </button>
            )}
            {s.stage === "approved" && (
              <button onClick={() => act("drop")}>模拟丢确认</button>
            )}
          </div>
        </div>
        <div className="gl-log">
          <small>执行轨迹　/　{graph ? "图检查点" : "业务行"}</small>
          <ol>
            {s.history.map((h, n) => (
              <li key={n}>{h}</li>
            ))}
          </ol>
          {!s.history.length && <p>等待第一个工具调用</p>}
          <div className="gl-count">
            写工具 <b>{s.attempts} 次</b>　售后记录 <b>{s.writes} 条</b>
          </div>
        </div>
      </div>
    </div>
  );
}
