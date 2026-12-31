export type Plan = {
  fenced: boolean;
  verified: boolean;
  gap: number;
  prepare: number;
  pods: number;
  quota: number;
  incoming: number;
  retry: number;
};
export const base: Plan = {
  fenced: true,
  verified: true,
  gap: 3,
  prepare: 40,
  pods: 48,
  quota: 2400,
  incoming: 1000,
  retry: 20,
};
export const presets = [
  { name: "温备接管", plan: base },
  { name: "旧主未隔离", plan: { ...base, fenced: false } },
  { name: "复制落后", plan: { ...base, gap: 12, verified: false } },
  { name: "积压失控", plan: { ...base, pods: 32, incoming: 1600 } },
];
export function forecast(p: Plan) {
  const seconds = 15 + Math.max(25, p.prepare) + 30 + 10;
  const gate = !p.fenced
    ? "需隔离旧主"
    : p.gap > 5
      ? "恢复点超标"
      : !p.verified
        ? "发券待核查"
        : null;
  const worker = p.pods * 50;
  const capacity = Math.min(worker, p.quota);
  const done = Math.floor((capacity * 100) / (100 + p.retry));
  const net = done - p.incoming;
  const drain = net > 0 ? Math.ceil(1000000 / net) : null;
  const minRate = Math.ceil(
    ((p.incoming + Math.ceil(1000000 / 600)) * (100 + p.retry)) / 100,
  );
  const requiredPods = Math.ceil(minRate / 50);
  const series = Array.from({ length: 21 }, (_, i) =>
    Math.max(0, 1000000 - net * i * 60),
  );
  return {
    seconds,
    gate,
    worker,
    capacity,
    done,
    net,
    drain,
    requiredPods,
    minRate,
    series,
  };
}
export function duration(s: number) {
  const hours = Math.floor(s / 3600),
    minutes = Math.floor((s % 3600) / 60);
  return (
    (hours ? hours + " 时 " : "") +
    (minutes ? minutes + " 分 " : "") +
    (s % 60 || (!minutes && !hours) ? (s % 60) + " 秒" : "")
  );
}
