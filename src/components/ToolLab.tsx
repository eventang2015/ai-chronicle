import { useState } from "react";
import { after, type Progress } from "../../examples/agent-desk/src/tool-state";
import { estimate, plans } from "../../examples/model-ports";
const samples = [
  {
    label: "破损售后",
    goal: "damage",
    store: "A",
    id: "O100",
    item: "便携音箱",
    shipping: "delivered",
    tracking: "A-5566",
  },
  {
    label: "物流查询",
    goal: "track",
    store: "B",
    id: "O100",
    item: "保温杯",
    shipping: "delivered",
    tracking: "B-3366",
  },
  {
    label: "在途拦截",
    goal: "damage",
    store: "A",
    id: "O101",
    item: "键盘",
    shipping: "moving",
    tracking: "A-5567",
  },
] as const;
const names = {
  lookup: "查询中",
  review: "待主管审批",
  approved: "已批准，等待登记",
  done: "已完成",
  blocked: "在途，不能申请",
  rejected: "主管已拒绝",
  lost: "回执未保存",
};
type State = keyof typeof names;
export function ToolLab() {
  const [index, choose] = useState(0),
    [facts, setFacts] = useState<Progress>({}),
    [state, change] = useState<State>("lookup"),
    [events, log] = useState<string[]>([]),
    [mode, switchMode] = useState<keyof typeof plans>("hybrid");
  const s = samples[index],
    track = s.goal === "track";
  const first = events.length === 0,
    order = first ? !track : track;
  function reset(n: number) {
    choose(n);
    setFacts({});
    change("lookup");
    log([]);
  }
  function record(next: State, text: string) {
    change(next);
    log([...events, text]);
  }
  function read() {
    const next = order
      ? { ...facts, order_get: { item: s.item } }
      : {
          ...facts,
          shipping_get: { tracking: s.tracking, shipping: s.shipping },
        };
    const who = first ? (track ? "Qwen 0.5B" : "Qwen 1.5B") : "宿主策略";
    setFacts(next);
    record(
      after(s.goal, next),
      who +
        " → " +
        (order
          ? "order_get · " + s.item
          : "shipping_get · " +
            s.tracking +
            (s.shipping === "moving" ? " 在途" : " 已签收")),
    );
  }
  function apply() {
    const replay = state === "lost";
    const next = {
      ...facts,
      return_apply: { receipt: "R-01", existing: replay },
    };
    setFacts(next);
    record(
      after(s.goal, next),
      replay
        ? "新 Worker → return_apply · 复用 R-01"
        : "return_apply · 登记成功 R-01",
    );
  }
  const rows = state === "lost" || facts.return_apply ? 1 : 0;
  const permitted =
    state === "lookup"
      ? first
        ? "order_get / shipping_get"
        : order
          ? "order_get"
          : "shipping_get"
      : state === "approved" || state === "lost"
        ? "return_apply"
        : "无";
  const cost = estimate(plans[mode]);
  return (
    <>
      <div className="tl-demo">
        <div className="tl-tabs">
          {samples.map((x, n) => (
            <button key={n} aria-pressed={index === n} onClick={() => reset(n)}>
              {x.label}
            </button>
          ))}
          <button onClick={() => reset(index)}>重置</button>
        </div>
        <div className="tl-grid">
          <div className="tl-panel">
            <small>
              门店 {s.store}　/　订单 {s.id}
            </small>
            <h3>{track ? "包裹到哪了？" : "商品破损，能申请售后吗？"}</h3>
            <div className="tl-states">
              {["发现", "查询", "审批", "登记"].map((label, n) => (
                <span
                  key={label}
                  data-active={
                    n === 0 ||
                    (n === 1 && events.length > 0) ||
                    (n === 2 &&
                      !track &&
                      state !== "lookup" &&
                      state !== "blocked") ||
                    (n === 3 && rows === 1)
                  }
                >
                  {label}
                </span>
              ))}
            </div>
            <div className="tl-info" aria-live="polite">
              <strong>{names[state]}</strong>
              <p>可调用工具　{permitted}</p>
              {state === "review" && (
                <p>
                  主管 ann 正在审核 {facts.order_get?.item} ·{" "}
                  {facts.shipping_get?.tracking}，已签收。通过后只登记申请。
                </p>
              )}
              {state === "approved" && (
                <p>选择正常提交，或让工具提交后丢失确认。</p>
              )}
              {state === "lost" && (
                <p>
                  申请已经写入，工作流仍停在 approved。旧租约过期，新 Worker
                  将以原业务键重试。
                </p>
              )}
              {state === "done" && (
                <p>
                  {track
                    ? "两项事实齐全。查询不创建售后单。"
                    : facts.return_apply?.existing
                      ? "拒绝旧提交，复用已有回执。"
                      : "申请已登记，未执行退款。"}
                </p>
              )}
            </div>
            <div className="tl-actions">
              {state === "lookup" && (
                <button onClick={read}>
                  {first ? "执行模型选择" : "补齐另一项查询"}
                </button>
              )}
              {state === "review" && (
                <>
                  <button
                    onClick={() => record("approved", "主管 ann · 批准 rev 2")}
                  >
                    主管通过
                  </button>
                  <button
                    onClick={() => record("rejected", "主管 ann · 拒绝 rev 2")}
                  >
                    拒绝申请
                  </button>
                </>
              )}
              {state === "approved" && (
                <>
                  <button onClick={apply}>正常登记</button>
                  <button
                    onClick={() =>
                      record("lost", "return_apply · 数据库提交，确认丢失")
                    }
                  >
                    模拟丢回执
                  </button>
                </>
              )}
              {state === "lost" && (
                <button onClick={apply}>新 Worker 接管</button>
              )}
              {["done", "rejected", "blocked"].includes(state) && (
                <button onClick={() => reset(index)}>再试一次</button>
              )}
            </div>
          </div>
          <div className="tl-trace" aria-live="polite">
            <small>执行记录　/　MCP · stdio</small>
            <ol>
              <li>tools/list · 发现 3 个工具</li>
              {events.map((event, i) => (
                <li key={i}>{event}</li>
              ))}
            </ol>
            <div className="tl-count">
              售后申请 <b>{rows} 条</b>　已保存回执{" "}
              <b>{facts.return_apply?.receipt ?? "无"}</b>
            </div>
          </div>
        </div>
      </div>
      <p className="ad-note">
        线上使用本地样例的查询次序和 Worker
        的状态函数。审批与故障可交互模拟，R-01
        是示意回执。页面不会调用模型或写入订单。
      </p>
      <h2>哪些材料会发往云端？</h2>
      <p>
        切换下一次知识问答的模型配置。计价按教学假设，未计本机资源、网络和重试。
      </p>
      <div className="tl-demo">
        <div className="tl-tabs">
          {(["local", "hybrid", "cloud"] as const).map((key, i) => (
            <button
              key={key}
              aria-pressed={mode === key}
              onClick={() => switchMode(key)}
            >
              {["全本地", "混合", "全云端"][i]}
            </button>
          ))}
        </div>
        <div className="tl-panel" aria-live="polite">
          <strong className="tl-cost">
            单次 {cost.perQuery.toFixed(6)}　建库 {cost.indexing.toFixed(6)}
          </strong>
          <p>
            {mode === "local"
              ? "两台 Qwen 与两个 BGE 都在本机，没有托管 API 费用。"
              : mode === "hybrid"
                ? "本地 BGE 做嵌入与重排。仅将获准的问题和入选证据交给云端生成。"
                : "建库片段与查询送往嵌入服务，问题和六段候选送往重排服务，问题和入选证据送往生成服务。"}
          </p>
          <a href="/technology/act-migration/">查看用量与计算方式 ↗</a>
        </div>
      </div>
    </>
  );
}
