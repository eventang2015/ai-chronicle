export type Plan = {
  rps: number;
  l1: number;
  l2: number;
  pool: number;
  slots: number;
  input: number;
  output: number;
};
export const base: Plan = {
  rps: 100,
  l1: 40,
  l2: 50,
  pool: 4,
  slots: 72,
  input: 1000,
  output: 100,
};
export const presets = [
  { name: "午间高峰", plan: base },
  { name: "缓存冷启", plan: { ...base, l1: 0, l2: 0 } },
  { name: "并发受限", plan: { ...base, slots: 24 } },
  { name: "精简上下文", plan: { ...base, input: 600, output: 80 } },
];
export const limits = {
  seconds: 10,
  wait: 250,
  target: 800,
  input: 110000,
  output: 9000,
};
export function estimate(p: Plan) {
  const misses = (1 - p.l1 / 100) * (1 - p.l2 / 100);
  const service = p.input / 10 + 5 * p.output;
  const caps = [
    {
      name: "数据库",
      rate: misses === 0 ? Infinity : (p.pool * 1000) / (80 * misses),
    },
    { name: "推理槽位", rate: (p.slots * 1000) / service },
    { name: "输入配额", rate: limits.input / p.input },
    { name: "输出配额", rate: limits.output / p.output },
  ];
  const bottleneck = caps.reduce((a, b) => (a.rate <= b.rate ? a : b));
  return { service, caps, bottleneck };
}
export function percentile(values: number[], q: number) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.ceil(q * sorted.length) - 1];
}
// Virtual milliseconds. Both stages book the earliest free slot in arrival order.
function reserve(
  free: number[],
  arrival: number,
  duration: number,
  earliest = 0,
) {
  let i = 0;
  for (let j = 1; j < free.length; j++) if (free[j] < free[i]) i = j;
  const start = Math.max(free[i], arrival, earliest);
  if (start - arrival > limits.wait + 1e-7) return null;
  free[i] = start + duration;
  return free[i];
}
export function run(p: Plan) {
  const { service, bottleneck, caps } = estimate(p);
  const connections: number[] = Array(p.pool).fill(0),
    slots: number[] = Array(p.slots).fill(0);
  const offered = p.rps * limits.seconds;
  const ready: { at: number; arrival: number }[] = [],
    times: number[] = [];
  let local = 0,
    shared = 0,
    db = 0,
    dbDrop = 0,
    modelDrop = 0,
    good = 0;
  // Spread hits deterministically with separate accumulators for L1 and eligible L2 reads.
  let credit1 = 0,
    credit2 = 0;
  for (let i = 0; i < offered; i++) {
    const at = (i * 1000) / p.rps;
    credit1 += p.l1;
    if (credit1 >= 100) {
      local++;
      credit1 -= 100;
      ready.push({ at, arrival: at + 1 });
      continue;
    }
    credit2 += p.l2;
    if (credit2 >= 100) {
      shared++;
      credit2 -= 100;
      ready.push({ at, arrival: at + 5 });
      continue;
    }
    db++;
    const arrival = reserve(connections, at + 5, 80);
    if (arrival === null) dbDrop++;
    else ready.push({ at, arrival });
  }
  ready.sort((a, b) => a.arrival - b.arrival);
  const spacing = Math.max(
    (p.input * 1000) / limits.input,
    (p.output * 1000) / limits.output,
  );
  let next = 0;
  for (const job of ready) {
    const finish = reserve(slots, job.arrival, service, next);
    if (finish === null) {
      modelDrop++;
      continue;
    }
    next = finish - service + spacing;
    const duration = finish - job.at;
    times.push(duration);
    if (duration <= limits.target + 1e-7) good++;
  }
  const completed = times.length;
  const tokensIn = completed * p.input,
    tokensOut = completed * p.output;
  const micro = tokensIn * 2 + tokensOut * 8;
  return {
    offered,
    local,
    shared,
    db,
    dbDrop,
    modelDrop,
    completed,
    good,
    late: completed - good,
    p95: percentile(times, 0.95),
    p99: percentile(times, 0.99),
    tokensIn,
    tokensOut,
    perThousand: good ? micro / 1000 / good : null,
    bottleneck,
    caps,
  };
}
