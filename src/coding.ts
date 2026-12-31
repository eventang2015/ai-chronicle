// Browser and CLI share a contract, a candidate catalogue and a feedback policy.
export type Rule = "base" | "boundary" | "region" | "complete";
export const expressions: Record<Rule, string> = {
  base: "vip || cents > 9900",
  boundary: "vip || cents >= 9900",
  region: "!remote && (vip || cents > 9900)",
  complete: "!remote && (vip || cents >= 9900)",
};
export const cases = [
  {
    id: "below",
    label: "差 1 分",
    cents: 9899,
    vip: false,
    remote: false,
    free: false,
  },
  {
    id: "exact",
    label: "恰好达标",
    cents: 9900,
    vip: false,
    remote: false,
    free: true,
  },
  {
    id: "above",
    label: "超过门槛",
    cents: 9901,
    vip: false,
    remote: false,
    free: true,
  },
  {
    id: "member",
    label: "会员低额",
    cents: 1200,
    vip: true,
    remote: false,
    free: true,
  },
  {
    id: "far",
    label: "偏远高额",
    cents: 12000,
    vip: false,
    remote: true,
    free: false,
  },
  {
    id: "farVip",
    label: "偏远会员",
    cents: 1200,
    vip: true,
    remote: true,
    free: false,
  },
];
export const issue = "普通单满 99 元包邮，会员免门槛。偏远地区一律不包邮。";
export function check(rule: Rule) {
  return cases.map((c) => {
    const eligible =
      c.vip ||
      (rule === "base" || rule === "region" ? c.cents > 9900 : c.cents >= 9900);
    const actual =
      eligible && (!(rule === "region" || rule === "complete") || !c.remote);
    return { ...c, actual, pass: actual === c.free };
  });
}
// This replaces an LLM with a small feedback-driven policy over known edits.
export function propose(rule: Rule, failed: string[]): Rule | null {
  if (failed.includes("exact")) {
    if (rule === "base") return "boundary";
    if (rule === "region") return "complete";
  }
  if (failed.includes("far") || failed.includes("farVip")) {
    if (rule === "base") return "region";
    if (rule === "boundary") return "complete";
  }
  return null;
}
export type Config = {
  budget: number;
  scope: "all" | "local" | "remote";
  stale: boolean;
  reject: boolean;
};
export const defaults: Config = {
  budget: 2,
  scope: "all",
  stale: false,
  reject: false,
};
export const scenarios: [string, Partial<Config>][] = [
  ["完整修复", {}],
  ["遗漏回归", { scope: "local" }],
  ["版本冲突", { stale: true }],
  ["预算耗尽", { budget: 1 }],
];
export const stopText = {
  passed: ["通过验收", "六条业务断言全部通过，等待代码审查。"],
  partial: [
    "证据不足",
    "选中的测试已通过。独立验收仍有失败，不能宣布修复完成。",
  ],
  stale: [
    "需要重新定位",
    "读取后文件发生变化，原来的坐标和旧文本不再可信。停止写入，刷新快照。",
  ],
  denied: [
    "拒绝越界修改",
    "测试文件只读。工具层拒绝修改预期值，保留失败证据。",
  ],
  limit: [
    "暂停交接",
    "修改额度不足。保存当前规则、失败用例与下一步建议，等待后续处理。",
  ],
  stuck: ["转人工复核", "没有可用的新候选。保留反例，避免重复相同补丁。"],
};
export function simulate(c: Config) {
  if (!Number.isInteger(c.budget) || c.budget < 0 || c.budget > 3)
    throw new RangeError("budget");
  let rule: Rule = "base";
  const rounds = [];
  const seen = new Set<Rule>();
  let stop: keyof typeof stopText = "stuck";
  for (;;) {
    seen.add(rule);
    const results = check(rule).map((row) => ({
      ...row,
      visible: c.scope === "all" || row.remote === (c.scope === "remote"),
    }));
    const failed = results.filter((r) => r.visible && !r.pass).map((r) => r.id);
    const next = propose(rule, failed);
    rounds.push({ rule, results, failed, next });
    if (!failed.length) {
      stop = results.every((r) => r.pass) ? "passed" : "partial";
      break;
    }
    if (rounds.length - 1 >= c.budget) {
      stop = "limit";
      break;
    }
    if (c.reject) {
      stop = "denied";
      break;
    }
    if (c.stale) {
      stop = "stale";
      break;
    }
    if (!next || seen.has(next)) break;
    rule = next;
  }
  return { rounds, stop };
}
