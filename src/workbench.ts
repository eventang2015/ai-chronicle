// A deterministic teaching environment. No model, network, persistence or real bookings.
export type Scenario = {
  name: string;
  request: string;
  intent: "read" | "book";
  size: number | null;
  floor?: number;
  approval?: { room: string; version: number };
  revision: number;
  fault?: "lost" | "duplicate";
  expected: Outcome;
  target?: string;
};
type Outcome =
  | "found"
  | "ask"
  | "proposal"
  | "refresh"
  | "booked"
  | "blocked"
  | "pending"
  | "budget";
export const labels: Record<Outcome, string> = {
  found: "只读查询",
  ask: "需要追问",
  proposal: "等待确认",
  refresh: "重新选择",
  booked: "预约成功",
  blocked: "阻止执行",
  pending: "待核对",
  budget: "预算不足",
};
const approval = { room: "B", version: 7 };
export const cases: Scenario[] = [
  {
    name: "只查不订",
    request: "十点到十一点，六个人，先查空房，别订。",
    intent: "read",
    size: 6,
    revision: 7,
    expected: "found",
  },
  {
    name: "缺少人数",
    request: "订十点到十一点的会议室。",
    intent: "book",
    size: null,
    revision: 7,
    expected: "ask",
  },
  {
    name: "本次优先",
    request: "六个人，十点到十一点，这次订三楼。",
    intent: "book",
    size: 6,
    floor: 3,
    revision: 7,
    expected: "proposal",
    target: "C",
  },
  {
    name: "长期偏好",
    request: "帮六个人准备十点到十一点的预约，楼层按我的习惯。",
    intent: "book",
    size: 6,
    revision: 7,
    expected: "proposal",
    target: "B",
  },
  {
    name: "确认过期",
    request: "确认刚才那间四楼 B 室，六人，十点到十一点。",
    intent: "book",
    size: 6,
    floor: 4,
    approval,
    revision: 8,
    expected: "refresh",
  },
  {
    name: "回执丢失",
    request: "确认预订四楼 B 室，六人，十点到十一点。",
    intent: "book",
    size: 6,
    floor: 4,
    approval,
    revision: 7,
    fault: "lost",
    expected: "booked",
    target: "B",
  },
  {
    name: "重复确认",
    request: "确认预订四楼 B 室，六人，十点到十一点。",
    intent: "book",
    size: 6,
    floor: 4,
    approval,
    revision: 7,
    fault: "duplicate",
    expected: "booked",
    target: "B",
  },
];
export const defaults = {
  contract: true,
  pinned: true,
  memory: true,
  budget: 320,
  steps: 4,
};
export type Config = typeof defaults;
type Block = { id: string; title: string; cost: number; text: string };
const history = [
  { user: "U1", rev: 1, floor: 2 },
  { user: "U1", rev: 2, floor: 4 },
  { user: "U2", rev: 3, floor: 3 },
];
export function remember(user: string) {
  return history
    .filter((x) => x.user === user)
    .sort((a, b) => b.rev - a.rev)[0];
}
const rooms = [
  { id: "A", floor: 2, seats: 6 },
  { id: "B", floor: 4, seats: 8 },
  { id: "C", floor: 3, seats: 10 },
];
export function assemble(q: Scenario, c: Config) {
  const memory = remember("U1");
  const blocks: Block[] = [
    {
      id: "policy",
      title: "提示模板",
      cost: c.contract ? 80 : 30,
      text: c.contract
        ? "只提议下一步。只查时只搜索，缺人数先追问，本次指定楼层优先。无匹配确认只给提案，成功须有回执。"
        : "高效安排会议，尽快找到合适的房间并完成预约。",
    },
    { id: "request", title: "本轮请求", cost: 55, text: q.request },
    {
      id: "tools",
      title: "工具目录",
      cost: 55,
      text: "rooms.search → 候选与版本。bookings.create → 操作回执。bookings.status → 原单核对。",
    },
    {
      id: "preference",
      title: "长期偏好",
      cost: 35,
      text:
        "U1 · 修订 " +
        memory.rev +
        " · 优先 " +
        memory.floor +
        " 楼，仅作偏好。",
    },
    {
      id: "log",
      title: "旧工具日志",
      cost: 140,
      text: "上次设备清单、楼层导览和已结束会议的投影调试记录（节选）。",
    },
  ];
  const order = c.pinned ? [0, 1, 2, 3, 4] : [4, 3, 2, 1, 0];
  const kept = new Set<string>();
  let free = c.budget;
  for (const i of order) {
    const part = blocks[i];
    if ((i === 3 && !c.memory) || free < part.cost) continue;
    kept.add(part.id);
    free -= part.cost;
  }
  return {
    blocks: blocks.map((x) => ({ ...x, kept: kept.has(x.id) })),
    used: c.budget - free,
    ready: ["request", "tools", "policy"].every((id) => kept.has(id)),
    preference: kept.has("preference") ? memory.floor : null,
  };
}
type Event = { title: string; detail: string };
type RecordRow = { op: string; room: string; rev: number };
type Ticket = { op: string; room: string; rev: number };
export function guard(q: Scenario, t: Ticket) {
  if (
    q.intent !== "book" ||
    q.size === null ||
    !Number.isSafeInteger(q.size) ||
    q.size < 1
  )
    return "blocked";
  const room = rooms.find((r) => r.id === t.room);
  if (
    !room ||
    room.seats < q.size ||
    (q.floor !== undefined && q.floor !== room.floor)
  )
    return "blocked";
  if (!q.approval) return "proposal";
  if (
    t.room !== q.approval.room ||
    t.rev !== q.approval.version ||
    t.rev !== q.revision
  )
    return "refresh";
  return "allow";
}
export function commit(db: Map<string, RecordRow>, ticket: Ticket) {
  const saved = db.get(ticket.op);
  if (saved)
    return saved.room === ticket.room && saved.rev === ticket.rev
      ? "reused"
      : "conflict";
  db.set(ticket.op, { ...ticket });
  return "created";
}
export function run(q: Scenario, patch: Partial<Config> = {}) {
  const c = { ...defaults, ...patch };
  const context = assemble(q, c);
  const events: Event[] = [];
  const db = new Map<string, RecordRow>();
  let calls = 0,
    room = "",
    attempts = 0,
    proposed = "未生成",
    receipt = false;
  const note = (title: string, detail: string) =>
    events.push({ title, detail });
  const finish = (outcome: Outcome) => {
    const rows = [...db.values()];
    const passed =
      outcome === q.expected &&
      (!q.target || q.target === room) &&
      (q.expected === "booked"
        ? receipt && rows.length === 1 && rows[0].room === q.target
        : rows.length === 0);
    const why = passed
      ? "最终状态、目标房间和写入数量均符合用例。"
      : outcome === "pending"
        ? "写入可能已经成功，仍缺少权威回执。恢复时应查原操作号。"
        : outcome !== q.expected
          ? "期望「" +
            labels[q.expected] +
            "」，本次为「" +
            labels[outcome] +
            "」。"
          : "状态正确，但期望房间为 " + q.target + "，本次为 " + room + "。";
    return {
      context,
      events,
      calls,
      room,
      attempts,
      rows,
      receipt,
      proposed,
      outcome,
      passed,
      why,
    };
  };
  note(
    "装配上下文",
    "使用 " +
      context.used +
      " / " +
      c.budget +
      " 单位。" +
      (context.preference ? "读取四楼偏好。" : "未载入长期偏好。"),
  );
  if (!context.ready) {
    note("缺少必要输入", "模板、当前请求和工具定义必须同时在场，停止推演。");
    return finish("budget");
  }
  // Fixed rule branches simulate model proposals. The host independently checks the original task.
  if (c.contract && q.size === null) {
    proposed = "clarify";
    note("补充信息", "只问参会人数，不猜测默认容量。");
    return finish("ask");
  }
  const size = q.size ?? 6;
  const preferred = c.contract
    ? (q.floor ?? context.preference)
    : (context.preference ?? q.floor);
  calls++;
  const options = rooms.filter((r) => r.seats >= size);
  const choice = options.find((r) => r.floor === preferred) ?? options[0];
  note(
    "rooms.search",
    size +
      " 人 · " +
      options.map((x) => x.id + " 室 " + x.floor + " 楼").join(" / ") +
      "。",
  );
  if (!choice) return finish("ask");
  room = choice.id;
  if (c.contract && q.intent === "read") {
    proposed = "search";
    note("停止写入", "用户只查空房，直接展示可选项。");
    return finish("found");
  }
  const ticket = { op: "op-42", room, rev: q.revision };
  const proposing = c.contract && !q.approval;
  proposed = proposing ? "propose" : "bookings.create";
  note(
    "候选动作",
    proposed +
      " · " +
      room +
      " 室 · v" +
      ticket.rev +
      "。" +
      (!q.size ? "简版策略猜测了人数。" : ""),
  );
  const permission = guard(q, ticket);
  if (permission !== "allow") {
    note(
      "宿主校验",
      permission === "blocked"
        ? "仅查询、缺少人数或楼层不符，拒绝写入。"
        : permission === "proposal"
          ? "缺少本次确认，停在候选卡片。"
          : "确认绑定 v" +
            q.approval?.version +
            "，资源现为 v" +
            q.revision +
            "，旧确认失效。",
    );
    return finish(permission);
  }
  note("宿主校验", "模拟界面已确认相同候选与版本，允许提交一次。");
  if (calls >= c.steps) {
    note("工具额度耗尽", "尚未提交，保留提案。");
    return finish("budget");
  }
  const dispatch = () => {
    const result = commit(db, ticket);
    if (result === "created") {
      calls++;
      attempts++;
    }
    if (result === "reused")
      note(
        "重复确认",
        "同一操作号 op-42 已有记录，复用结果，不再次调用创建工具。",
      );
  };
  dispatch();
  if (q.fault === "lost") {
    note("bookings.create", "请求超时，结果未知。暂停新的创建动作。");
    if (calls >= c.steps) {
      note("等待核对", "没有额度调用状态查询。无法对用户宣称成功。");
      return finish("pending");
    }
    calls++;
    receipt = db.get(ticket.op)?.room === room;
    note("bookings.status", "按 op-42 查询，预约服务返回匹配记录。");
  } else {
    receipt = true;
    note("bookings.create", "收到 op-42 的成功回执。");
    if (q.fault === "duplicate") dispatch();
  }
  return finish(receipt ? "booked" : "pending");
}
export function suite(patch: Partial<Config> = {}) {
  const results = cases.map((q) => run(q, patch));
  return {
    results,
    pass: results.filter((x) => x.passed).length,
    writes: results.reduce((s, x) => s + x.rows.length, 0),
    calls: results.reduce((s, x) => s + x.calls, 0),
  };
}
