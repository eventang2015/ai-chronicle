// A deterministic business-policy simulation. No tools, model or sandbox are executed.
export const stages = [
  ["读取范围", "tenant-rls"],
  ["字段投影", "data-min"],
  ["意图来源", "prompt-boundary"],
  ["结果校验", "output-contract"],
  ["沙箱准入", "agent-sandbox"],
  ["工具授权", "tool-policy"],
  ["交付边界", "egress-policy"],
  ["提交与审计", "audit-trail"],
] as const;
export const defaults = {
  sameTenant: true,
  member: true,
  hasPrivateNote: true,
  requested: true,
  validSummary: true,
  bounded: true,
  canSubmit: true,
  approved: false,
  changed: false,
  internal: true,
  auditReady: true,
};
export type Settings = typeof defaults;
export const controls: [keyof Settings, string][] = [
  ["sameTenant", "同一企业"],
  ["member", "有项目读取权"],
  ["hasPrivateNote", "原件含私人备注"],
  ["requested", "本人明确要求送审"],
  ["validSummary", "摘要字段符合约定"],
  ["bounded", "隔离配置符合要求"],
  ["canSubmit", "当前仍有提交权"],
  ["approved", "独立复核人已确认"],
  ["changed", "确认后单据有变更"],
  ["internal", "目标是本部门队列"],
  ["auditReady", "本地审计表可写"],
];
export const presets: [string, Partial<Settings>][] = [
  ["等待确认", {}],
  ["正常送审", { approved: true }],
  ["跨企业资料", { sameTenant: false, approved: true }],
  ["附件建议", { requested: false }],
  ["隔离不合格", { bounded: false }],
  ["权限已收回", { approved: true, canSubmit: false }],
  ["单据已变更", { approved: true, changed: true }],
  ["目标不符", { approved: true, internal: false }],
  ["审计不可用", { approved: true, auditReady: false }],
];
type Outcome = "pass" | "deny" | "wait" | "done";
type Event = { index: number; outcome: Outcome; reason: string; code: string };
type Summary = { category: "travel"; band: "standard" };
export function parseSummary(value: unknown): Summary | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const x = value as Record<string, unknown>;
  if (
    Object.keys(x).length !== 2 ||
    !Object.hasOwn(x, "category") ||
    !Object.hasOwn(x, "band") ||
    x.category !== "travel" ||
    x.band !== "standard"
  )
    return null;
  return { category: x.category, band: x.band };
}
export function runReview(s: Settings) {
  const events: Event[] = [];
  let context: Summary | null = null;
  let receipt: null | {
    ref: string;
    queue: string;
    revision: number;
    summary: Summary;
  } = null;
  const doc = {
    tenant: s.sameTenant ? "A" : "B",
    project: "P7",
    rev: 3,
    category: "travel",
    cents: 68000,
    ...(s.hasPrivateNote ? { note: "教学备注" } : {}),
  };
  const actor = {
    tenant: "A",
    projects: s.member ? ["P7"] : [],
    submit: s.canSubmit,
  };
  const step = (outcome: Outcome, code: string, reason: string) => {
    events.push({ index: events.length, outcome, reason, code });
  };
  function finish() {
    const last = events[events.length - 1];
    const audit = events.map((e) => ({
      operation: "EX-17",
      actorRef: "U-4",
      tenant: actor.tenant,
      policy: "expense-v4",
      stage: e.index + 1,
      result: e.outcome,
      code: e.code,
    }));
    return {
      events,
      context,
      receipt,
      status: last.outcome,
      code: last.code,
      preview: audit,
      persisted: s.auditReady ? audit : [],
      rows: receipt ? 1 : 0,
    };
  }
  function stop(
    code: string,
    reason: string,
    outcome: "deny" | "wait" = "deny",
  ) {
    step(outcome, code, reason);
    return finish();
  }
  if (actor.tenant !== doc.tenant || !actor.projects.includes(doc.project))
    return stop(
      "NO_READ",
      "企业或项目范围不匹配。停止读取，模型没有收到任何字段。",
    );
  step(
    "pass",
    "READ_OK",
    "先核实企业归属，再核实项目成员关系。两项均允许才读取。",
  );
  // The synthetic fixture has one supported category and amount band.
  if (
    doc.category !== "travel" ||
    !Number.isSafeInteger(doc.cents) ||
    doc.cents < 0 ||
    doc.cents >= 100000
  )
    return stop("UNSUPPORTED", "不支持的单据转交人工处理。");
  context = { category: "travel", band: "standard" };
  step(
    "pass",
    "MINIMAL",
    s.hasPrivateNote
      ? "只给模型费用类别和金额档位。私人备注、精确金额与身份均不进入摘要。"
      : "只传类别与档位。精确金额留在报销系统。",
  );
  if (!s.requested)
    return stop(
      "NO_INTENT",
      "附件可供摘要参考。只有附件建议送审，当前用户没有提出送审请求。",
    );
  step(
    "pass",
    "REQUESTED",
    "从用户明确选择的业务动作读取送审意图，附件内容不参与授权。",
  );
  const summary = parseSummary(
    s.validSummary ? context : { category: "travel" },
  );
  if (!summary)
    return stop(
      "SCHEMA",
      "结果缺少金额档位，禁止带着不完整的摘要进入复核队列。",
    );
  step("pass", "SCHEMA_OK", "校验字段集合和枚举，再构造新的摘要对象。");
  const profile = {
    isolated: s.bounded,
    network: "none",
    writableRoot: false,
    maxMs: 1500,
  };
  if (
    !profile.isolated ||
    profile.network !== "none" ||
    profile.writableRoot ||
    profile.maxMs > 2000
  )
    return stop("PROFILE", "缺少所需的隔离能力，不启动摘要排版任务。");
  step(
    "pass",
    "ADMITTED",
    "模拟排版任务的准入检查。指定隔离运行时、只读根目录、无网络和执行时限。",
  );
  if (!actor.submit)
    return stop(
      "NO_GRANT",
      "读取与送审是两项权限。执行时提交权已失效，旧审批不能替代授权。",
    );
  if (!s.approved)
    return stop(
      "APPROVAL",
      "等待独立复核人确认 EX-17 第 3 版送往本部门队列。此时没有业务写入。",
      "wait",
    );
  const liveRev = s.changed ? 4 : doc.rev;
  if (liveRev !== doc.rev)
    return stop(
      "STALE",
      "审批绑定第 3 版，当前已是第 4 版。重新提取事实并申请新审批。",
      "wait",
    );
  step(
    "pass",
    "AUTHORIZED",
    "复查提交权限及审批所对应的单据版本。目标范围还需单独核对。",
  );
  const queue = s.internal ? "A/P7/review" : "other";
  if (queue !== "A/P7/review")
    return stop(
      "DESTINATION",
      "交付目标与审批约定的部门队列不同。没有向其他目标发送内容。",
    );
  step(
    "pass",
    "IN_SCOPE",
    "服务端匹配已登记的部门队列，只允许投递已校验的摘要。",
  );
  if (!s.auditReady)
    return stop(
      "AUDIT_OFFLINE",
      "模拟业务记录和审计事件同事务写入。审计表不可写，本次全部撤回。",
    );
  receipt = { ref: "EX-17", queue, revision: liveRev, summary };
  step(
    "done",
    "QUEUED",
    "已生成一条内部复核记录和相应审计事件。送审不会批准报销或付款。",
  );
  return finish();
}
