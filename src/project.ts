export const cases = [
  {
    name: "正常批准",
    ticket: "T1",
    subject: "破损退换",
    failures: 0,
    decision: "approved",
  },
  {
    name: "超时重试",
    ticket: "T2",
    subject: "延迟到货",
    failures: 1,
    decision: "approved",
  },
  {
    name: "主管驳回",
    ticket: "T1",
    subject: "破损退换",
    failures: 0,
    decision: "rejected",
  },
  {
    name: "耗尽重试",
    ticket: "T3",
    subject: "缺失配件",
    failures: 3,
    decision: null,
  },
] as const;
export const blocks = [
  {
    title: "NestJS API",
    label: "接单 · 角色校验",
    file: "api",
    topic: "desk-guard",
    detail:
      "坐席 alice 发送工单编号，HTTP 守卫选择身份，校验管道拒绝未知字段，服务端根据成员关系确定门店。",
  },
  {
    title: "PostgreSQL",
    label: "运行 · 钱包 · 事件",
    file: "schema",
    topic: "desk-schema",
    detail:
      "在一个事务中保存运行版本、冻结点数、待发引用和事件。成功或最终失败时在另一个事务里结算。",
  },
  {
    title: "Relay",
    label: "待发扫描",
    file: "execution",
    topic: "desk-queue",
    detail:
      "转发器每 250 毫秒扫描一次到期记录，先在数据库预约下次补发时间，再向队列发布。每批最多 16 条。",
  },
  {
    title: "BullMQ",
    label: "Redis 消息队列",
    file: "transport",
    topic: "desk-queue",
    detail:
      "队列只传递租户和运行号。消费者读回数据库里的权威状态，重复投递不能重复结算。",
  },
  {
    title: "Worker",
    label: "租约 · 起草 · 结算",
    file: "execution",
    topic: "desk-worker",
    detail:
      "执行者领取 30 秒租约，通过只读工具取工单，按版本查缓存或手册，生成后复核代次与权限，再回写 PostgreSQL。",
  },
  {
    title: "人工审核",
    label: "主管 · HTTP 决策",
    file: "runs",
    topic: "desk-review",
    detail:
      "主管 ann 通过 API 读取草稿并提交决定。数据库锁定运行并保护终态。批准只记录决定，不发送消息。",
  },
] as const;
export type Snapshot = {
  label: string;
  block: number;
  message: string;
  state: string;
  attempt: number;
  held: number;
  spent: number;
  available: number;
  events: string[];
  draft: string | null;
};
export function trace(scenario: (typeof cases)[number]) {
  const path: Snapshot[] = [],
    events: string[] = [];
  let attempt = 0,
    held = 0,
    spent = 0,
    state = "未提交",
    draft: string | null = null;
  function push(label: string, block: number, message: string, event?: string) {
    if (event) events.push(event);
    path.push({
      label,
      block,
      message,
      state,
      attempt,
      held,
      spent,
      available: 120 - held - spent,
      events: [...events],
      draft,
    });
  }
  push(
    "提交",
    0,
    "alice 在门店 A 提交 " +
      scenario.ticket +
      "，请求键为 r9。重复发送同一请求只复用一笔运行。",
  );
  held = 12;
  state = "queued";
  push(
    "预占",
    1,
    "固定手册第 7 版，预占 12 点。运行号和待发记录一起提交，API 可以返回 202。",
    "queued",
  );
  for (let round = 1; round <= 3; round++) {
    push(
      "派发 " + round,
      2,
      "扫描到期的 r9，延后下一次可见时间。消费成功以前，待发记录仍可用于恢复。",
    );
    push(
      "投递 " + round,
      3,
      "消息只携带 A 与 r9。投递本身不计费，实际执行以数据库的当前状态为准。",
    );
    state = "running";
    attempt++;
    push(
      "执行 " + round,
      4,
      "领取第 " +
        round +
        " 次执行资格。锁定运行时登记 30 秒租约，提交后再运行起草逻辑。",
      "started",
    );
    if (round <= scenario.failures) {
      if (round === 3) {
        held = 0;
        state = "failed";
        push(
          "释放",
          1,
          "第三次生成仍然失败，删除待发记录，返还全部冻结，不再进入人工审核。",
          "failed",
        );
        break;
      }
      state = "queued";
      push(
        "重试",
        4,
        "固定生成器模拟超时。本次没有草稿，保留原预占并将运行重新置为待处理。",
        "retry",
      );
      continue;
    }
    draft = scenario.subject + " · 请补充购买凭证";
    state = "review";
    held = 0;
    spent = 8;
    push(
      "结算",
      1,
      "验证代次和坐席资格，保存草稿与唯一费用流水。收取 8 点，退回 4 点，等待主管审核。",
      "review",
    );
    state = scenario.decision!;
    push(
      state === "approved" ? "批准" : "驳回",
      5,
      "主管 ann " +
        (state === "approved"
          ? "批准了建议，未向客户发送消息。"
          : "驳回了建议，已经完成的生成工作仍按约定计费。") +
        "重复相同决定不增加流水。",
      state,
    );
    break;
  }
  return path;
}
