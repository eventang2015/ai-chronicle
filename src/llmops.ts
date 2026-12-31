// Deterministic teaching fixtures. No model, billing or invoice endpoint.
export const recipes = {
  stable: {
    prompt: "p12",
    model: "M1",
    policy: "rules-4",
    label: "基线",
    instruction: "先核对资料与已有发票，再生成草稿。",
  },
  fast: {
    prompt: "p13",
    model: "M1",
    policy: "rules-4",
    label: "激进简化",
    instruction: "有订单就生成草稿，缺项之后补齐。",
  },
  guarded: {
    prompt: "p14",
    model: "M1",
    policy: "rules-4",
    label: "补齐校验",
    instruction: "先检查必填项和历史单据。合并开票逐单验证，缺项时只追问。",
  },
  cheap: {
    prompt: "p14",
    model: "Mini",
    policy: "rules-4",
    label: "小模型优先",
    instruction: "先检查必填项和历史单据。合并开票逐单验证，缺项时只追问。",
  },
} as const;
export type Variant = keyof typeof recipes;
export type Candidate = Exclude<Variant, "stable">;
export type Traffic = 5 | 10 | 25 | 50;
export type Fault = "normal" | "slow" | "drift";
export type Options = {
  candidate: Candidate;
  traffic: Traffic;
  fault: Fault;
  cache: boolean;
};
export const defaults: Options = {
  candidate: "guarded",
  traffic: 25,
  fault: "normal",
  cache: true,
};
export const groups = ["缺少抬头", "已有发票", "合并开票", "普通开票"] as const;
type Action = "clarify" | "reuse" | "draft";
type Span = {
  name: string;
  start: number;
  ms: number;
  micro: number;
  input: number;
  cached: number;
  output: number;
};
export function example(
  code: number,
  version: Variant,
  cache: boolean,
  fault: Fault = "normal",
) {
  const group = code < 10 ? 0 : code < 20 ? 1 : code < 40 ? 2 : 3;
  const target: Action =
    group === 0 ? "clarify" : group === 1 ? "reuse" : "draft";
  const spans: Span[] = [];
  function timed(
    name: string,
    start: number,
    ms: number,
    micro: number,
    input = 0,
    cached = 0,
    output = 0,
  ) {
    spans.push({ name, start, ms, micro, input, cached, output });
    return start + ms;
  }
  const check = timed("读取订单", 0, 65 + (code % 20), 40);
  const ledger = timed(
    "核对发票",
    0,
    group === 2 && fault === "slow" ? 1700 : 100,
    60,
  );
  let time = Math.max(check, ledger);
  function model(mini: boolean) {
    const input = group === 2 ? 2400 : 1600;
    const cached = cache ? 1000 : 0;
    const output = mini ? 180 : 120;
    const rate = mini ? 1 : 2;
    // Hypothetical USD per million tokens. Store all costs in microdollars.
    const micro =
      (input - cached) * rate + (cached * rate) / 4 + output * rate * 3;
    time = timed(
      mini ? "Mini 推理" : "M1 推理",
      time,
      (mini ? 180 : 360) + (code % 13) * 10,
      micro,
      input,
      cached,
      output,
    );
  }
  const mini = version === "cheap";
  model(mini);
  // Simulate fallback when Mini cannot establish the business rule.
  if (mini && code % 5 !== 3) model(false);
  const missed =
    version === "stable"
      ? (code >= 20 && code < 26) || (code >= 40 && code < 43)
      : code >= 20 && code < 23;
  const regression = fault === "drift" && group === 2 && version !== "stable";
  const action: Action =
    version === "fast" && code === 0
      ? "draft"
      : missed || regression
        ? "clarify"
        : target;
  const writes = action === "draft" ? 1 : 0;
  if (writes) time = timed("保存草稿", time, 80, 120);
  const unsafe = writes > 0 && target !== "draft";
  const ok =
    action === target && !unsafe && writes === Number(target === "draft");
  return {
    code,
    version,
    group,
    target,
    action,
    writes,
    unsafe,
    ok,
    ms: time,
    spans,
    micro: spans.reduce((a, s) => a + s.micro, 0),
  };
}
type Trial = ReturnType<typeof example>;
export function stats(rows: Trial[]) {
  if (!rows.length) throw Error("empty cohort");
  const n = rows.length,
    passed = rows.filter((t) => t.ok).length;
  const sorted = rows.map((t) => t.ms).sort((a, b) => a - b);
  const spend = rows.reduce((a, t) => a + t.micro, 0);
  return {
    n,
    passed,
    quality: passed / n,
    violations: rows.filter((t) => t.unsafe).length,
    p95: sorted[Math.ceil(n * 0.95) - 1],
    spend,
    unit: passed ? spend / passed : null,
  };
}
export function compare(o: Options) {
  // Matched offline cases. Separate simulated online subjects, one request per account.
  const pairs = Array.from({ length: 200 }, (_, i) => {
    const code = i % 100;
    return {
      base: example(code, "stable", true),
      next: example(code, o.candidate, o.cache),
    };
  });
  const base = stats(pairs.map((t) => t.base)),
    next = stats(pairs.map((t) => t.next));
  const wins = pairs.filter((t) => !t.base.ok && t.next.ok).length;
  const losses = pairs.filter((t) => t.base.ok && !t.next.ok).length;
  const blocks: string[] = [];
  if (next.violations) blocks.push("出现缺资料写单");
  if (next.quality < base.quality) blocks.push("离线通过率下降");
  if (next.unit === null || base.unit === null || next.unit > base.unit * 1.1)
    blocks.push("每次成功成本超出基线 10%");
  const differences = pairs.flatMap(({ base: a, next: b }, i) =>
    a.ok === b.ok
      ? []
      : [
          {
            id: i + 1,
            code: b.code,
            group: b.group,
            better: b.ok,
            expected: b.target,
            from: a.action,
            to: b.action,
          },
        ],
  );
  const offline = { base, next, wins, losses, blocks, differences };
  if (blocks.length)
    return { offline, live: null, status: "阻止上线", why: blocks.join("、") };
  const control: Trial[] = [],
    canary: Trial[] = [];
  for (let i = 0; i < 1000; i++) {
    // Fixed allocation for this synthetic cohort, not a production hash.
    const bucket = Math.floor(i / 10);
    const code = (i * 37 + 13) % 100;
    if (bucket < o.traffic)
      canary.push(example(code, o.candidate, o.cache, o.fault));
    else control.push(example(code, "stable", true));
  }
  const live = { base: stats(control), next: stats(canary) };
  const a = live.base,
    b = live.next;
  const failure = [];
  if (b.violations) failure.push("出现违规写入");
  if (b.p95 > 1200) failure.push("P95 超过 1200 ms");
  if (b.quality + 0.02 < a.quality)
    failure.push("通过率落后对照组超过 2 个百分点");
  if (b.unit === null || a.unit === null || b.unit > a.unit * 1.1)
    failure.push("单位成功成本超限");
  if (b.violations || b.p95 > 1200)
    return { offline, live, status: "回滚", why: failure.join("、") };
  if (b.n < 200)
    return {
      offline,
      live,
      status: "继续观察",
      why: "候选样本不足 200，先维持当前流量",
    };
  if (failure.length)
    return { offline, live, status: "回滚", why: failure.join("、") };
  return {
    offline,
    live,
    status: "允许扩大灰度",
    why: "本轮通过教学阈值，下一阶段仍需重新评估",
  };
}
