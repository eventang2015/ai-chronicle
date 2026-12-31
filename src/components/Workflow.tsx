import { useState } from "react";
import traces from "../workflow-traces.json";
import "../styles/workflow.css";

const outcomes: Record<string, string> = {
  review: "等待主管审核",
  partial: "库存查询中止",
  lost: "写单回执丢失",
  created: "换货单已创建",
  rejected: "主管已拒绝",
  hold: "缺货挂起",
  stale: "版本过期，需重审",
};
const notes: Record<string, [string, string]> = {
  fast: [
    "政策通过且有库存，299 元未达到人工审核门槛，直接创建换货单。",
    "graph-routing",
  ],
  review: [
    "主管看到的是第 3 版订单。恢复时，审核节点从入口再次执行，取回答复后才会分流。",
    "review-gate",
  ],
  stockout: [
    "库存为零是有效结果。流程走向 hold，停下等待业务处理，没有发起重试。",
    "graph-routing",
  ],
  stale: [
    "主管查看的是第 3 版，恢复时订单已更新到第 4 版。原审批不能授权新版换货。",
    "review-gate",
  ],
  retry: [
    "库存第一次查询失败，第二次成功。两次尝试在同一超级步内完成，只有一次合并。",
    "graph-retry",
  ],
  partial: [
    "库存连续失败两次，完整检查点还停在起点。已成功的政策核验有独立记录，恢复只补查库存。",
    "graph-retry",
  ],
  lost: [
    "换货单已落库，图还没拿到回执。恢复时用原操作号查回已有记录，不再新建。",
    "graph-replay",
  ],
};
const names: Record<string, string> = {
  policy: "政策",
  stock: "库存",
  route: "分流",
  review: "审核",
  commit: "写单",
  hold: "挂起",
  reject: "拒绝",
};
const labels: Record<string, string> = {
  policy: "政策核验",
  stock: "库存查询",
  review: "审核进入",
  commit: "提交尝试",
  reused: "复用回执",
};
type Values = {
  amount: number;
  order: string;
  rev: number;
  sku: string;
  eligible?: boolean;
  available?: number;
  approved?: boolean;
  branch?: string;
  result?: string;
};
export function Workflow() {
  const [idx, setIdx] = useState(1);
  const [action, setAction] = useState<"start" | "approve" | "reject">("start");
  const [step, setStep] = useState<number | null>(null);
  const scene = traces[idx];
  const run =
    action === "reject" && scene.rejected ? scene.rejected : scene.accepted;
  const waiting = action === "start" && run.before;
  const data = waiting || run.after;
  const status = waiting && run.pause ? run.pause : run.outcome;
  const current = step ?? data.frames.length - 1;
  const frame = data.frames[current];
  const v: Values = frame.values;
  const [note, link] = notes[run.scene];
  function move(next: typeof action) {
    setAction(next);
    setStep(null);
  }
  return (
    <div className="wf-lab">
      <div className="wf-tabs" role="group" aria-label="换货场景">
        {traces.map(({ label }, i) => (
          <button
            key={label}
            aria-pressed={idx === i}
            onClick={() => {
              setIdx(i);
              move("start");
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="wf-bar">
        <div>
          <small>
            工单 {v.order}　/　{v.sku}　·　¥{v.amount / 100}
          </small>
          <strong aria-live="polite">{outcomes[status]}</strong>
        </div>
        <div className="wf-actions">
          {waiting ? (
            run.pause === "review" ? (
              <>
                <button className="wf-primary" onClick={() => move("approve")}>
                  同意换货
                </button>
                <button onClick={() => move("reject")}>拒绝申请</button>
              </>
            ) : (
              <button className="wf-primary" onClick={() => move("approve")}>
                恢复原线程
              </button>
            )
          ) : (
            <button
              onClick={() => {
                move("start");
                if (!run.pause) setStep(current === 0 ? null : 0);
              }}
            >
              {run.pause
                ? "回到暂停点"
                : current === 0
                  ? "查看终态"
                  : "回到起点"}
            </button>
          )}
        </div>
      </div>
      <div className="wf-grid">
        <section className="wf-state">
          <div className="wf-caption">
            <b>检查点</b>
            <small>选一步查看当时的状态</small>
          </div>
          <div className="wf-path">
            {data.frames.map(({ step, next }, i) => (
              <button
                key={step}
                aria-pressed={i === current}
                onClick={() => setStep(i)}
              >
                <small>0{step}</small>
                <span>
                  {!i
                    ? "受理"
                    : i === 1
                      ? "汇合"
                      : i === 2
                        ? "分流"
                        : next.length
                          ? "审核"
                          : "结束"}
                </span>
              </button>
            ))}
          </div>
          <div className="wf-caption">
            <small>STEP 0{frame.step}　/　next</small>
            <b>{frame.next.map((n) => names[n]).join(" + ") || "无后续节点"}</b>
          </div>
          <dl>
            {[
              ["订单版本", "v" + v.rev],
              [
                "换货资格",
                v.eligible === undefined
                  ? "待确认"
                  : v.eligible
                    ? "符合"
                    : "不符",
              ],
              ["可用库存", v.available ?? "待确认"],
              ["路由选择", v.branch ?? "待分流"],
              [
                "审批结果",
                v.approved === undefined ? "—" : v.approved ? "同意" : "拒绝",
              ],
              ["写单结果", v.result ? outcomes[v.result] : "—"],
            ].map(([k, x]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{x}</dd>
              </div>
            ))}
          </dl>
          <details>
            <summary>查看快照 JSON</summary>
            <pre>
              {JSON.stringify({ thread_id: run.thread, ...frame }, null, 2)}
            </pre>
          </details>
        </section>
        <aside>
          <div className="wf-caption">
            <b>{waiting ? "暂停时" : "结束时"}的累计记录</b>
            <small>业务版本 v{data.currentRev}</small>
          </div>
          <div className="wf-counts">
            {Object.entries({ ...data.metrics, rows: data.rows }).map(
              ([k, x]) => (
                <div key={k}>
                  <strong>{x}</strong>
                  {labels[k] ?? "换货单数"}
                </div>
              ),
            )}
          </div>
          <p>{note}</p>
          <a href={"/technology/" + link + "/"}>阅读原理 ↗</a>
        </aside>
      </div>
    </div>
  );
}
