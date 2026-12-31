// All exchanges are fictional deterministic fixtures, never network requests.
export const scenarios = [
  ["ok", "正常协作"],
  ["input", "补充币种"],
  ["offline", "报价断流"],
  ["late", "旧报价迟到"],
  ["revoked", "授权撤回"],
  ["lost", "回执丢失"],
  ["reject", "明确拒绝"],
  ["release", "补偿失败"],
] as const;
export type Scenario = (typeof scenarios)[number][0];
export const defaults = {
  approval: true,
  recovery: true,
  financeFirst: true,
  limit: 1500,
};
export type Options = typeof defaults;
type Actor = "协调器" | "库存工具" | "预算助手" | "报价助手" | "采购服务";
type Channel = "MCP" | "A2A" | "本地" | "业务";
type State = {
  stock: number | null;
  quote: number | null;
  budget: number | null;
  version: number;
  held: number;
  drafts: number;
  calls: number;
  status: string;
  task: string;
};
type Event = {
  actor: Actor;
  channel: Channel;
  title: string;
  reason: string;
  data: unknown;
  state: State;
};
type Patch = {
  rev: number;
  branch: "quote" | "budget";
  task: string;
  amount: number;
};
const tasks = { quote: "t7", budget: "b2" };
const operation = "R17/v3/draft";
export function merge(s: State, input: Patch, seen: number) {
  if (input.rev !== 3 || input.task !== tasks[input.branch]) return "obsolete";
  if (!Number.isSafeInteger(input.amount) || input.amount < 0) return "invalid";
  if (s[input.branch] !== null)
    return s[input.branch] === input.amount ? "duplicate" : "conflict";
  if (seen !== s.version) return "reload";
  s[input.branch] = input.amount;
  s.version++;
  return "saved";
}
function rpc(id: string, method: string, params: object, result: object) {
  return {
    request: { jsonrpc: "2.0", id, method, params },
    response: { jsonrpc: "2.0", id, result },
  };
}
function mcp(name?: string) {
  const v = "2026-07-28",
    method = name ? "tools/call" : "tools/list";
  const _meta = {
    "io.modelcontextprotocol/protocolVersion": v,
    "io.modelcontextprotocol/clientCapabilities": {},
    "io.modelcontextprotocol/clientInfo": {
      name: "purchasing",
      version: "1.0",
    },
  };
  const params = name ? { _meta, name, arguments: { sku: "M24" } } : { _meta };
  const result = name
    ? {
        resultType: "complete",
        content: [{ type: "text", text: "库存 4 台" }],
        structuredContent: { available: 4 },
        isError: false,
      }
    : {
        resultType: "complete",
        cacheScope: "private",
        ttlMs: 30000,
        tools: [
          {
            name: "inventory.read",
            description: "查询可用库存",
            inputSchema: {
              type: "object",
              properties: { sku: { type: "string" } },
              required: ["sku"],
            },
          },
        ],
      };
  return {
    headers: {
      "MCP-Protocol-Version": v,
      "Mcp-Method": method,
      ...(name ? { "Mcp-Name": name } : {}),
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    ...rpc(name ? "s2" : "s1", method, params, result),
  };
}
const a2aHeaders = { "A2A-Version": "1.0", "Content-Type": "application/json" };
function task(id: string, state: string, artifact?: object) {
  return {
    id,
    contextId: id === "t7" ? "c8" : "c2",
    status: { state: "TASK_STATE_" + state },
    ...(artifact
      ? {
          artifacts: [
            {
              artifactId: id === "t7" ? "quote" : "limit",
              parts: [{ data: artifact }],
            },
          ],
        }
      : {}),
  };
}
function send(
  seq: number,
  text: string,
  t: string,
  state: string,
  follow = false,
) {
  const message = {
    messageId: "msg-" + seq,
    role: "ROLE_USER",
    parts: [{ text }],
    ...(follow ? { taskId: t, contextId: "c8" } : {}),
  };
  const remote = task(t, state);
  if (state === "INPUT_REQUIRED")
    Object.assign(remote.status, {
      message: {
        messageId: "ask-1",
        contextId: "c8",
        taskId: t,
        role: "ROLE_AGENT",
        parts: [{ text: "请确认结算币种与税费口径" }],
      },
    });
  return {
    headers: a2aHeaders,
    ...rpc(
      "a" + seq,
      "SendMessage",
      { message, configuration: { returnImmediately: true } },
      { task: remote },
    ),
  };
}
export function run(scene: Scenario, options: Partial<Options> = {}) {
  const cfg = { ...defaults, ...options };
  const s: State = {
    stock: null,
    quote: null,
    budget: null,
    version: 0,
    held: 0,
    drafts: 0,
    calls: 0,
    status: "执行中",
    task: "未委派",
  };
  const events: Event[] = [];
  function log(
    actor: Actor,
    channel: Channel,
    title: string,
    reason: string,
    data: unknown,
  ) {
    if (channel === "MCP" || channel === "A2A") s.calls++;
    events.push({ actor, channel, title, reason, data, state: { ...s } });
  }
  function stop(status: string, reason: string) {
    s.status = status;
    log("协调器", "本地", status, reason, {
      request: "R17",
      revision: 3,
      operation,
      held: s.held,
      drafts: s.drafts,
    });
    return { events, final: { ...s } };
  }
  log(
    "库存工具",
    "MCP",
    "tools/list",
    "从当前目录找到只读库存工具。可见不代表已经获得写权限。",
    mcp(),
  );
  log(
    "预算助手",
    "A2A",
    "SendMessage · 预算",
    "先发起内部预算任务 b2。库存查询无需等待它完成。",
    send(1, "查询 R17 第三版的可用额度", "b2", "WORKING"),
  );
  s.stock = 4;
  log(
    "库存工具",
    "MCP",
    "tools/call",
    "需求 16 台，库存 4 台。确认可用量后只询价缺口 12 台。",
    mcp("inventory.read"),
  );
  const qty = 16 - s.stock;
  s.task = scene === "input" ? "待补充" : "处理中";
  log(
    "报价助手",
    "A2A",
    "SendMessage · 询价",
    "发给供应商的消息只有物料、数量和必要条件，不包含内部预算。",
    send(
      2,
      "M24 询价 " + qty + " 台" + (scene === "input" ? "" : "，CNY 含税"),
      "t7",
      scene === "input" ? "INPUT_REQUIRED" : "WORKING",
    ),
  );
  const accept = (key: Patch["branch"], amount: number) => {
    const input = { branch: key, rev: 3, amount, task: tasks[key] };
    const result = merge(s, input, 0);
    if (result === "reload") {
      log(
        "协调器",
        "本地",
        "版本冲突",
        "两个分支都读过 v0。重新读取当前版本，只合并本分支字段，不覆盖另一方。",
        { seen: 0, current: s.version, branch: key },
      );
      if (merge(s, input, s.version) !== "saved") throw Error("merge failed");
    } else if (result !== "saved") throw Error("invalid fixture");
    log(
      "协调器",
      "本地",
      "合并 " + key,
      "核对提供方、活动任务和申请修订后，更新共享记录。",
      { ...input, version: s.version },
    );
  };
  const finance = () => {
    const amount = cfg.limit * 100;
    log(
      "预算助手",
      "A2A",
      "GetTask · b2",
      "读取预算任务的最终产物。这是可用额度，还未预留。",
      {
        headers: a2aHeaders,
        ...rpc(
          "b3",
          "GetTask",
          { id: "b2" },
          task("b2", "COMPLETED", {
            limit: amount,
            currency: "CNY",
            unit: "fen",
          }),
        ),
      },
    );
    accept("budget", amount);
  };
  if (cfg.financeFirst) finance();
  if (scene === "input") {
    s.task = "处理中";
    log(
      "报价助手",
      "A2A",
      "SendMessage · 补充",
      "读取已核实的申请字段，新消息引用原任务 t7 和上下文 c8。",
      send(3, "CNY，含税", "t7", "WORKING", true),
    );
  }
  if (scene === "offline") {
    log(
      "报价助手",
      "A2A",
      "SubscribeToTask",
      "订阅先收到任务快照，随后断线。远端任务没有因此取消。",
      {
        headers: { ...a2aHeaders, Accept: "text/event-stream" },
        ...rpc(
          "a4",
          "SubscribeToTask",
          { id: "t7" },
          { task: task("t7", "WORKING") },
        ),
      },
    );
    if (!cfg.recovery) {
      if (!cfg.financeFirst) finance();
      return stop("待查报价", "保存 t7。等待重新查询，禁止使用部分报价。");
    }
  }
  if (scene === "late") {
    const old: Patch = { branch: "quote", rev: 2, task: "t6", amount: 90000 };
    const before = s.version;
    const result = merge(s, old, before);
    log(
      "协调器",
      "本地",
      "忽略旧报价",
      "t6 属于上次修订，不能覆盖当前申请，也不增加行版本。",
      { old, result, before, after: s.version },
    );
  }
  s.task = "已完成";
  const total = qty * 11000;
  log(
    "报价助手",
    "A2A",
    "GetTask · t7",
    scene === "offline"
      ? "按原任务号恢复，使用完整报价替换断流前的局部结果。"
      : "任务完成，读取正式报价。每台 110 元，含税共 1320 元。",
    {
      headers: a2aHeaders,
      ...rpc(
        "a5",
        "GetTask",
        { id: "t7" },
        task("t7", "COMPLETED", {
          sku: "M24",
          qty,
          total,
          currency: "CNY",
          unit: "fen",
        }),
      ),
    },
  );
  accept("quote", total);
  if (!cfg.financeFirst) finance();
  if (s.budget === null || s.quote === null || s.quote > s.budget)
    return stop("预算不足", "两份结果均已到达，但可用额度不足。不能创建草稿。");
  if (!cfg.approval)
    return stop("等待审批", "报价和额度均符合要求，当前申请尚未获批。");
  if (scene === "revoked")
    return stop("权限已撤回", "审批记录仍在，但写入前的权限复核未通过。");
  s.held = s.quote;
  log(
    "采购服务",
    "业务",
    "预留预算",
    "当前修订已获批。按申请与修订生成预留编号，记录后续操作号。",
    { holdId: "R17/v3/hold", amount: s.held, operation },
  );
  if (scene === "reject" || scene === "release") {
    log(
      "采购服务",
      "业务",
      "创建被拒绝",
      "平台明确回复未创建，才可以启动释放。",
      { operation, outcome: "rejected" },
    );
    if (scene === "release") {
      log(
        "采购服务",
        "业务",
        "释放暂时失败",
        "保留原预留编号和独立的释放操作号，不再创建草稿。",
        { releaseId: "R17/v3/release", outcome: "failed" },
      );
      if (!cfg.recovery)
        return stop(
          "待补偿",
          "预留尚未释放。持久化待办，安排后台重试或人工处理。",
        );
    }
    s.held = 0;
    log("采购服务", "业务", "释放预留", "预算服务确认释放，额度回到可用池。", {
      releaseId: "R17/v3/release",
      outcome: "released",
    });
    return stop("已补偿", "草稿未创建，预留已经释放。");
  }
  s.drafts = 1;
  if (scene === "lost") {
    log(
      "采购服务",
      "业务",
      "提交后断线",
      "采购服务已写入 1 条。协调器没收到回执，不能释放预算或再次提交。",
      { operation, observed: "timeout" },
    );
    if (!cfg.recovery)
      return stop("待核对", "仅保留原操作号和预留关系，不能报告成功。");
    log(
      "采购服务",
      "业务",
      "按原操作号核对",
      "权威查询确认已有草稿 D9，关联当前申请和金额。",
      { operation, draft: "D9", amount: s.held },
    );
  } else
    log(
      "采购服务",
      "业务",
      "创建草稿",
      "采购服务返回草稿 D9。未发起正式下单。",
      { operation, draft: "D9" },
    );
  return stop(
    "草稿已确认",
    "保留与草稿匹配的预算预留。整条协作链只创建了一张草稿。",
  );
}
