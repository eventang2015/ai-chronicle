// Deterministic teaching model. Each invocation owns one isolated simulation.
// It never opens a connection or calls a real order service.
export const scenarios = [
  ["normal", "正常改址"],
  ["foreign", "地址越权"],
  ["missing", "物流超时"],
  ["sealed", "审批后封箱"],
  ["lost", "回执丢失"],
  ["race", "双执行器接管"],
] as const;
export type Scenario = (typeof scenarios)[number][0];
export type Decision = "approve" | "reject";
export type Recovery = "query" | "retry";
export type Phase =
  "plan" | "read" | "approve" | "submit" | "unknown" | "done" | "stop";
export interface Command {
  tenant: string;
  user: string;
  order: string;
  op: string;
  target: string;
  expected: number;
}
export type Order = {
  tenant: string;
  owner: string;
  id: string;
  version: number;
  sealed: boolean;
  address: string;
};
type Receipt = { body: string; version: number };
export type Ledger = {
  order: Order;
  receipts: Map<string, Receipt>;
  writes: number;
};
export function initial(): Ledger {
  return {
    order: {
      tenant: "T1",
      owner: "U7",
      id: "O17",
      version: 7,
      sealed: false,
      address: "A@1",
    },
    receipts: new Map(),
    writes: 0,
  };
}
// Trusted actor is provided by the service. The proposed target is a
// versioned, immutable address-book entry. No free-form address is accepted.
export function allowed(ledger: Ledger, cmd: Command, scope: boolean) {
  const o = ledger.order;
  return (
    scope &&
    o.tenant === cmd.tenant &&
    o.owner === cmd.user &&
    o.id === cmd.order &&
    cmd.tenant === "T1" &&
    cmd.user === "U7" &&
    ["B@2", "C@1"].includes(cmd.target)
  );
}
const key = (c: Command) => JSON.stringify([c.tenant, c.op]);
const body = (c: Command) =>
  JSON.stringify([c.user, c.order, c.expected, c.target]);
// Simulates one atomic receiver transaction for an already authenticated caller.
// Real deployments need a unique key and the receipt + order update in one transaction.
export function receive(
  db: Ledger,
  cmd: Command,
  approved: Command | null,
  scope = true,
) {
  if (!allowed(db, cmd, scope)) return "denied";
  if (!approved || key(cmd) !== key(approved) || body(cmd) !== body(approved))
    return "unapproved";
  const prior = db.receipts.get(key(cmd));
  if (prior) return prior.body === body(cmd) ? "duplicate" : "conflict";
  if (db.order.sealed || db.order.version !== cmd.expected) return "stale";
  db.order.address = cmd.target;
  db.order.version++;
  db.writes++;
  db.receipts.set(key(cmd), { body: body(cmd), version: db.order.version });
  return "committed";
}
// A worker must present the current lease generation to persist its result.
export type Task = { generation: number; status: "running" | "finished" };
export function finish(task: Task, generation: number) {
  if (task.generation !== generation || task.status !== "running") return false;
  task.status = "finished";
  return true;
}
export interface Frame {
  phase: Phase;
  title: string;
  detail: string;
  evidence: string;
  topic: string;
  version: number;
  address: string;
  sealed: boolean;
  writes: number;
  attempts: number;
  state: string;
}
export function run(
  scenario: Scenario,
  decision: Decision = "approve",
  recovery: Recovery = "query",
) {
  const db = initial(),
    frames: Frame[] = [];
  const proposed: Command = {
    tenant: "T1",
    user: "U7",
    order: "O17",
    expected: 7,
    target: scenario === "foreign" ? "T2/B@2" : "B@2",
    op: "OP9",
  };
  let attempts = 0;
  function record(
    phase: Phase,
    title: string,
    detail: string,
    evidence: string,
    topic: string,
    state: string,
  ) {
    frames.push({
      phase,
      title,
      detail,
      evidence,
      topic,
      version: db.order.version,
      address: db.order.address,
      sealed: db.order.sealed,
      writes: db.writes,
      attempts,
      state,
    });
  }
  record(
    "plan",
    "先确定这一次要改什么",
    "用户说「仅把 O17 改送驿站」。从当前会话读取租户和用户。目的地只对本单生效，长期偏好保持原样。",
    "T1 / U7　·　O17 → " + proposed.target,
    "memgpt",
    "提取意图",
  );
  if (!allowed(db, proposed, true)) {
    record(
      "stop",
      "拒绝跨租户的地址",
      "工具参数格式合法，但地址属于另一家店铺。服务端在读取对方的详情之前终止，不允许由模型自行换个身份重试。",
      "policy = deny　·　未发起审批",
      "mcp-auth",
      "已拒绝",
    );
    return frames;
  }
  record(
    "read",
    "分派两个只读任务",
    "仓库检查是否封箱，物流分支核对能否改派。两个分支只提供证据，主流程持有唯一的写入入口。",
    "订单版本 7　·　仓库允许　·　物流" +
      (scenario === "missing" ? "待定" : "允许"),
    "orchestrator",
    "并行核查",
  );
  if (scenario === "missing") {
    record(
      "stop",
      "证据不全，暂停并交给人工",
      "在总截止时间前仍未收到物流结果。没有证据支持改派，保留未决工单。迟到的响应不能自行恢复提交。",
      "等待预算耗尽　·　缺少物流证据",
      "agent-middleware",
      "转人工",
    );
    return frames;
  }
  record(
    "approve",
    "请核对改址提案",
    "审批 P9 绑定用户 U7、订单 O17 第 7 版和驿站 B 的第 2 版地址。检查点已保存，等待期间无需占用工作进程。",
    "P9　·　A@1 → B@2　·　仅本单",
    "interrupt",
    "等待确认",
  );
  if (decision === "reject") {
    record(
      "stop",
      "撤回本次提案",
      "用户未同意修改，关闭审批记录并释放预算。拒绝决定也要保存，防止迟到的确认重复打开任务。",
      "P9 = rejected　·　订单不变",
      "interrupt",
      "已取消",
    );
    return frames;
  }
  const approved = { ...proposed };
  const task: Task = { generation: 1, status: "running" };
  let worker = task.generation;
  record(
    "submit",
    "固定操作编号，再发送",
    "先保存确认决定和不可变命令。后续执行器从持久记录里读取相同操作编号，网络重试不能生成另一笔业务操作。",
    "P9 = approved　·　OP9　·　预期版本 7",
    "durable",
    "准备提交",
  );
  if (scenario === "sealed") {
    db.order.sealed = true;
    db.order.version++;
    record(
      "submit",
      "仓库抢先封箱",
      "批准完成后、写入到达前，仓库独立更新订单。旧审批仍指向第 7 版。接收端必须在同一次条件更新里比较版本和封箱状态。",
      "warehouse.seal　·　v7 → v8",
      "interrupt",
      "外部变更",
    );
  }
  const send = () => {
    attempts++;
    return receive(db, proposed, approved);
  };
  const result = send();
  if (result === "stale") {
    record(
      "stop",
      "条件更新没有命中",
      "版本已变，不能覆盖封箱后的状态。告知用户未修改地址，必要时另走承运商拦截流程。版本的增加来自仓库。",
      "affectedRows = 0　·　保留 A@1",
      "durable",
      "版本冲突",
    );
    return frames;
  }
  if (result !== "committed") throw Error(result);
  if (scenario === "lost" || scenario === "race") {
    record(
      "unknown",
      "订单已改，执行器没收到响应",
      "订单快照展示模拟订单库的真实状态。执行器只看到超时，尚不能向用户承诺结果。先按原操作编号恢复。",
      "OP9　·　请求超时　·　执行端结果未知",
      "durable",
      "结果未知",
    );
    if (scenario === "race" || recovery === "retry") {
      const oldWorker = worker;
      if (scenario === "race") worker = ++task.generation;
      const repeated = send();
      if (repeated !== "duplicate") throw Error(repeated);
      record(
        "submit",
        scenario === "race"
          ? "执行器乙接管，原请求再次到达"
          : "使用同一编号重投",
        "接收端验证权限和载荷后找到了 OP9 的回执。返回原版本，不再修改订单。只有接收端提供有效去重保证时才可以这样重投。",
        "OP9　·　duplicate　·　复用回执 v8",
        "durable",
        "已去重",
      );
      if (scenario === "race" && !finish(task, oldWorker))
        record(
          "submit",
          "拒收旧执行器的迟到结果",
          "模拟接管后记录的执行代次是 2。甲仍持有第 1 代，不能再覆盖任务状态。业务幂等和运行状态的并发保护分别负责不同的写入。",
          "任务更新条件　1 ≠ 2　·　拒绝旧代次",
          "harness",
          "已接管",
        );
    } else {
      const receipt = db.receipts.get(key(proposed));
      if (!receipt || receipt.body !== body(proposed))
        throw Error("missing receipt");
      record(
        "submit",
        "按原编号找到了回执",
        "查询 OP9，核对目标快照和版本。若查询只是暂时没有结果，应继续对账或转人工，不能据此认定失败。",
        "receipt(OP9)　·　confirmed v" + receipt.version,
        "durable",
        "核对回执",
      );
    }
  }
  const passed =
    db.writes === 1 &&
    db.order.address === approved.target &&
    db.order.version === approved.expected + 1 &&
    finish(task, worker);
  record(
    passed ? "done" : "stop",
    passed ? "验收通过，只改了一次" : "验收异常，暂停通知",
    "从订单库核对地址、版本与写入次数。确认业务后置条件满足后才能报告成功。提交请求次数与生效次数分别统计。",
    "O17　·　B@2　·　v8　·　实际改址 " + db.writes + " 次",
    "tau-bench",
    passed ? "已完成" : "待复核",
  );
  return frames;
}
