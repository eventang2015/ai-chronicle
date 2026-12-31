export type Config = {
  tenant: "A" | "B";
  credits: number;
  revoke: boolean;
  backup: boolean;
  duplicate: boolean;
  publish: boolean;
};
export const base: Config = {
  tenant: "A",
  credits: 40,
  revoke: false,
  backup: false,
  duplicate: false,
  publish: false,
};
export const scenarios = [
  { name: "正常执行", config: base },
  { name: "重复投递", config: { ...base, duplicate: true, publish: true } },
  { name: "排队撤权", config: { ...base, revoke: true } },
  { name: "主路故障", config: { ...base, backup: true } },
];
export const defaults = scenarios[1].config;
export type Frame = {
  stage: string;
  service: string;
  detail: string;
  topic: string;
  available: number;
  held: number;
  spent: number;
  entries: number;
  deliveries: number;
  state: string;
  doc: string;
  active: number;
};
export function replay(c: Config) {
  if (!Number.isInteger(c.credits) || c.credits < 0 || c.credits > 40)
    throw RangeError("credits");
  const frames: Frame[] = [];
  const a = c.tenant === "A",
    actor = a ? "u1" : "u2",
    key = c.tenant + "/case-27";
  const hold = 12;
  let held = 0,
    spent = 0,
    entries = 0,
    deliveries = 0,
    active = 7,
    doc = "—",
    state = "待受理";
  function record(
    stage: string,
    service: string,
    detail: string,
    topic: string,
  ) {
    frames.push({
      stage,
      service,
      detail,
      topic,
      available: c.credits - held - spent,
      held,
      spent,
      entries,
      deliveries,
      state,
      doc,
      active,
    });
  }
  record(
    "鉴权",
    "NestJS · Policy",
    actor +
      " 有权读取门店 " +
      c.tenant +
      " 的 T1。注册中心解析到售后助手第 7 版，准备按 " +
      key +
      " 创建运行。",
    "agent-registry",
  );
  if (c.credits < hold) {
    state = "余额不足";
    record(
      "拒绝",
      "PostgreSQL · ROLLBACK",
      "需要预占 12 点。余额条件不满足，撤销本次建单，不写发件箱，也不会投递。",
      "budget-ledger",
    );
    return frames;
  }
  held = hold;
  state = "已受理";
  record(
    "预占",
    "PostgreSQL · COMMIT",
    "同一事务写入版本 7、冻结 12 点并登记发件箱。现在可以向客户端返回运行号。",
    "outbox-relay",
  );
  const changed = c.publish && a;
  if (changed) active = 8;
  state = "已入队";
  record(
    "入队",
    "Redis Streams · XADD",
    "消息只带租户和运行号。" +
      (changed
        ? "门店 A 已发布第 8 版，新工单改用 A8，当前工单仍锁定 A7。"
        : "当前活动版本仍为第 7 版。") +
      (c.revoke ? " 此时管理员撤销了坐席权限。" : ""),
    "redis-streams",
  );
  deliveries = 1;
  if (c.revoke) {
    state = "权限撤回";
    record(
      "复核",
      "Worker · Policy",
      "消费者重新查询权限，拒绝读取工具和手册。尚未调用模型，准备释放全部冻结。",
      "policy-eval",
    );
  } else {
    state = "执行中";
    doc = c.tenant + "7";
    record(
      "取证",
      "Worker · Knowledge",
      "确认 ticket.read 仍可用。按租户和运行快照读取 " +
        doc +
        "，建议为「" +
        (a ? "请补充购买凭证" : "请联系本店售后") +
        "」。",
      "knowledge-service",
    );
    const [input, output] = c.backup ? [3, 10] : [2, 8];
    const charge = Math.ceil((1200 * input + 400 * output) / 1000) + 2;
    record(
      "推理",
      "Model Gateway · " + (c.backup ? "backup" : "primary"),
      (c.backup ? "主路发送前不可用，直接走备用。" : "主路健康。") +
        "输入 1,200、输出 400 token。合计 " +
        (1.2 * input + 0.4 * output).toFixed(1) +
        " 点向上取整，再加 2 点服务费，预计扣 " +
        charge +
        " 点。",
      "gateway-routing",
    );
    spent = charge;
    entries = 1;
  }
  held = 0;
  state = c.revoke ? "已拒绝" : "已完成";
  record(
    "结算",
    "PostgreSQL · COMMIT",
    "写入终态" +
      (spent ? "和一笔 " + spent + " 点的用量" : "，没有计费流水") +
      "，退回 " +
      (hold - spent) +
      " 点。" +
      (c.duplicate
        ? "事务已提交，但消费者在确认前退出。"
        : "提交成功后确认消息。"),
    "budget-ledger",
  );
  if (c.duplicate) {
    deliveries++;
    record(
      "接管",
      "Redis Streams · XACK",
      "新消费者接管未确认消息，锁定 " +
        key +
        " 并读到终态。跳过工具、模型和扣款，只确认本次投递。",
      "redis-streams",
    );
  }
  return frames;
}
