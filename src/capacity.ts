// Full attention, one GPU, equal-length requests. All internal memory values are bytes.
export const GiB = 2 ** 30;
export const models = {
  mini: { name: "3B · GQA", params: 3e9, layers: 28, heads: 8, dim: 128 },
  main: { name: "8B · GQA", params: 8e9, layers: 32, heads: 8, dim: 128 },
  dense: { name: "8B · MHA", params: 8e9, layers: 32, heads: 32, dim: 128 },
  large: { name: "14B · GQA", params: 14e9, layers: 48, heads: 8, dim: 128 },
} as const;
export type Plan = {
  model: keyof typeof models;
  memory: number;
  reserve: number;
  bits: 4 | 8 | 16;
  input: number;
  output: number;
  count: number;
  resident: boolean;
};
export const base: Plan = {
  model: "main",
  memory: 24,
  reserve: 3,
  bits: 16,
  input: 7680,
  output: 512,
  count: 8,
  resident: false,
};
export const cases: [string, Plan][] = [
  ["长文问答", base],
  ["短句客服", { ...base, input: 1536, count: 16 }],
  [
    "本地小模型",
    {
      ...base,
      model: "mini",
      memory: 8,
      reserve: 2,
      bits: 4,
      input: 3584,
      count: 2,
    },
  ],
  ["双模型共卡", { ...base, bits: 8, count: 12, resident: true }],
  ["加载不足", { ...base, model: "large", count: 1 }],
];
export function plan(p: Plan) {
  const m = models[p.model];
  if (
    !m ||
    ![4, 8, 16].includes(p.bits) ||
    ![p.memory, p.input, p.output, p.count].every(
      (v) => Number.isSafeInteger(v) && v > 0,
    ) ||
    !Number.isFinite(p.reserve) ||
    p.reserve < 0 ||
    p.reserve >= p.memory
  )
    throw Error("Invalid budget");
  const budget = p.memory * GiB;
  const raw = (m.params * p.bits) / 8;
  // Illustrative metadata: one FP16 scale per 64 weights, no zero point.
  const metadata = p.bits === 16 ? 0 : Math.ceil(m.params / 64) * 2;
  const weights = raw + metadata;
  const fixed = p.reserve * GiB;
  const neighbor = p.resident ? 4 * GiB : 0;
  const perToken = 2 * m.layers * m.heads * m.dim * 2;
  const tokens = p.input + p.output;
  const slots = Math.ceil(tokens / 16) * 16;
  const perRequest = slots * perToken;
  const kv = p.count * perRequest;
  const available = budget - weights - neighbor - fixed;
  const fits = Math.max(0, Math.floor(available / perRequest));
  const total = weights + neighbor + fixed + kv;
  if (!Number.isSafeInteger(total)) throw Error("Budget out of range");
  const admitted = Math.min(p.count, fits);
  const status =
    available < 0
      ? "固定开销超预算"
      : !fits
        ? "单条序列超预算"
        : fits < p.count
          ? "需要分批"
          : "显存预算内";
  return {
    budget,
    raw,
    metadata,
    weights,
    fixed,
    neighbor,
    perToken,
    tokens,
    slots,
    perRequest,
    kv,
    available,
    fits,
    total,
    headroom: budget - total,
    admitted,
    waiting: p.count - admitted,
    status,
  };
}
export type Observation = {
  first: number;
  end: number;
  tokens: number;
  ok: boolean;
};
export function measure(
  rows: Observation[],
  seconds: number,
  firstLimit: number,
  stepLimit: number,
) {
  if (
    !Number.isFinite(seconds) ||
    seconds <= 0 ||
    ![firstLimit, stepLimit].every((n) => Number.isFinite(n) && n >= 0)
  )
    throw Error("Invalid window");
  let passed = 0,
    tokens = 0;
  const details = rows.map((r) => {
    if (!r.ok) return { step: null, pass: false };
    if (
      !Number.isInteger(r.tokens) ||
      r.tokens < 1 ||
      !Number.isFinite(r.first) ||
      !Number.isFinite(r.end) ||
      r.end < r.first ||
      r.first < 0
    )
      throw Error("Invalid trace");
    const step = r.tokens > 1 ? (r.end - r.first) / (r.tokens - 1) : null;
    const pass = r.first <= firstLimit && (step === null || step <= stepLimit);
    if (pass) passed++;
    tokens += r.tokens;
    return { step, pass };
  });
  return {
    details,
    passed,
    goodput: passed / seconds,
    throughput: tokens / seconds,
  };
}
// Fixed traces, independent of capacity estimates. All requests start during the observation window.
export const runs: Observation[][] = [
  [
    [250, 1250, 101],
    [330, 1530, 101],
    [410, 1810, 101],
    [450, 2050, 101],
  ],
  [
    [270, 1270, 101],
    [490, 1990, 101],
    [610, 2410, 101],
    [720, 2720, 101],
    [760, 3260, 101],
    [960, 3960, 101],
  ],
].map((batch) =>
  batch.map(([first, end, tokens]) => ({ first, end, tokens, ok: true })),
);
