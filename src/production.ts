export const roles = [
  ["alice", "A", "坐席"],
  ["ann", "A", "主管"],
  ["bob", "B", "坐席"],
  ["ben", "B", "主管"],
] as const;
export const actions = ["查工单", "审批", "读指标"] as const;
export const credentials = ["有效", "已过期", "已撤权"] as const;
export function inspect(
  role: (typeof roles)[number],
  action: (typeof actions)[number],
  credential: (typeof credentials)[number],
) {
  const [actor, tenant, job] = role;
  const endpoint =
    action === "查工单"
      ? "GET /v1/runs/accept31"
      : action === "审批"
        ? "POST /v1/runs/accept31/decision"
        : "GET /v1/metrics";
  const steps = [
    [
      "JWT",
      credential === "已过期"
        ? "令牌已过期，请重新获取凭证。"
        : "签名与时效通过，主体为 " + actor + "。",
      "jwt",
    ],
    [
      "RBAC",
      credential === "已撤权"
        ? "成员已停用，旧令牌仍在有效期内。"
        : job === "坐席" && action !== "查工单"
          ? "该操作需要主管角色。"
          : job + "可以" + action + "。",
      "rbac",
    ],
    ["RLS", "在事务中绑定 " + tenant + " 店，只能访问本店数据。", "rls"],
    [
      "业务",
      action === "读指标"
        ? "冻结 0 点，待发 0 笔。"
        : action === "审批"
          ? "主管批准，运行进入 approved，消费仍为 8 点。"
          : tenant === "A"
            ? "T2 · 延迟到货，尝试 2 次。"
            : "T1 · 保修咨询，尝试 1 次。",
      "drill",
    ],
  ];
  const status =
    credential === "已过期"
      ? 401
      : credential === "已撤权" || (job === "坐席" && action !== "查工单")
        ? 403
        : 200;
  return {
    endpoint,
    status,
    steps: steps.slice(0, status === 401 ? 1 : status === 403 ? 2 : 4),
  };
}
