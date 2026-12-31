// Deterministic teaching models. Costs, durations and labels are illustrative.
export function schedule(
  lengths: number[],
  slots: number,
  continuous: boolean,
) {
  const free = Array<number>(slots).fill(0);
  const jobs = lengths.map((length, i) => {
    const lane = continuous ? free.indexOf(Math.min(...free)) : i % slots;
    const start = !continuous && lane === 0 ? Math.max(...free) : free[lane];
    if (!continuous && lane === 0) free.fill(start);
    free[lane] = start + length;
    return { id: "ABCD"[i], lane, start, end: start + length, length };
  });
  const rounds = Math.max(...free);
  return {
    jobs,
    rounds,
    wait: jobs.reduce((s, j) => s + j.start, 0) / jobs.length,
  };
}
export function chunk(budget: number, active: number) {
  const available = budget - active;
  const size = 19;
  if (available <= 0) return [];
  return Array.from({ length: Math.ceil(size / available) }, (_, i) =>
    Math.min(available, size - i * available),
  );
}
export function verify(size: number, firstError: number) {
  const accepted = Math.min(size, firstError - 1);
  const emitted = accepted + 1;
  return { accepted, emitted, base: 10 * emitted, elapsed: 2 * size + 16 };
}
const requests = [
  ["查快递单号", 12, true, true],
  ["订单归类", 28, true, true],
  ["查保修期", 41, true, true],
  ["跨区换货", 54, false, true],
  ["发票抬头", 65, true, false],
  ["拆单追溯", 74, false, true],
  ["多份协议冲突", 87, false, true],
  ["投诉归因", 94, false, true],
] as const;
export function route(threshold: number) {
  const rows = requests.map(([name, score, small, strong]) => {
    const upgrade = score >= threshold;
    return {
      name,
      score,
      upgrade,
      pass: upgrade ? strong : small,
      cost: upgrade ? 5 : 1,
    };
  });
  return {
    rows,
    cost: rows.reduce((s, r) => s + r.cost, 0),
    strong: rows.filter((r) => r.upgrade).length,
    passed: rows.filter((r) => r.pass).length,
  };
}
