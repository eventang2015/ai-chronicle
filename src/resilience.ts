// Discrete-event model. Virtual milliseconds only, no network or external models.
// Each eligible logical request is recorded once. Upstream attempts are separate.
export const scenarios = [
  [
    "outage",
    "主模型故障",
    "主模型在第 0.5 至 3.1 秒之间返回 503，随后恢复。观察熔断和半开探测。",
  ],
  [
    "burst",
    "瞬时洪峰",
    "每两秒同时到达 6 条请求。令牌不足直接拒绝，已通过的请求仍受并发位置限制。",
  ],
  [
    "slow",
    "响应变慢",
    "主模型故障期间需要 1.8 秒。单次上限为 900 ms，超时后取消并尝试备用。",
  ],
  [
    "both",
    "主备同时故障",
    "故障期间主备共用的出口不可用。部分请求缺少有效政策快照，不能降级。",
  ],
  [
    "stream",
    "流式中断",
    "故障期间主模型先发出部分文字再断开。已经输出的请求禁止拼接另一模型的答案。",
  ],
  [
    "healthy",
    "正常流量",
    "每 450 ms 到达一个问题，主模型正常。用这一组作为对照。",
  ],
] as const;
export type Scenario = (typeof scenarios)[number][0];
export const defaults = {
  rate: 4,
  slots: 2,
  deadline: 2000,
  breaker: true,
  backup: true,
  degrade: true,
};
export type Config = typeof defaults;
export type Outcome =
  "primary" | "backup" | "source" | "refused" | "failed" | "partial";
export type Span = { label: string; start: number; end: number; why: string };
export type RequestLog = {
  id: number;
  arrival: number;
  duration: number;
  result: Outcome;
  spans: Span[];
  evidence: boolean;
  primary: number;
  backup: number;
};
export const labels: Record<Outcome, string> = {
  primary: "主模型",
  backup: "备用模型",
  source: "政策原文",
  refused: "入口拒绝",
  failed: "不可用",
  partial: "流已中断",
};
export class Bucket {
  private last = 0;
  private balance: number;
  constructor(refillPerSecond: number, capacity = refillPerSecond) {
    this.rate = refillPerSecond;
    this.capacity = capacity;
    this.balance = capacity;
  }
  private rate: number;
  private capacity: number;
  admit(ms: number) {
    const t = Math.max(this.last, ms);
    this.balance = Math.min(
      this.capacity,
      this.balance + ((t - this.last) * this.rate) / 1000,
    );
    this.last = t;
    if (this.balance < 1) return false;
    this.balance--;
    return true;
  }
}
export class Breaker {
  private generation = 0;
  private until = 0;
  private failures = 0;
  private probe = false;
  take(now: number) {
    if (now < this.until || this.probe) return null;
    const gen = this.generation;
    const trial = this.until > 0;
    this.probe = trial;
    let settled = false;
    return {
      trial,
      complete: (ok: boolean, at: number) => {
        if (settled || gen !== this.generation) return "忽略过期结果";
        settled = true;
        this.probe = false;
        if (ok) {
          this.failures = 0;
          this.until = 0;
          return trial ? "探测成功，恢复主路" : "主模型成功";
        }
        if (trial || ++this.failures >= 2) {
          this.until = at + 1600;
          this.generation++;
          return "熔断打开 1600 ms";
        }
        return "记录一次失败";
      },
    };
  }
}
export function summarize(rows: RequestLog[]) {
  const count = (result: Outcome) =>
    rows.filter((r) => r.result === result).length;
  const full = count("primary") + count("backup");
  const sorted = rows.map((r) => r.duration).sort((a, b) => a - b);
  return {
    total: rows.length,
    full,
    usable: full + count("source"),
    source: count("source"),
    refused: count("refused"),
    switched: count("backup"),
    attempts: rows.reduce((n, r) => n + r.primary + r.backup, 0),
    p95: sorted[Math.ceil(0.95 * rows.length) - 1] ?? 0,
  };
}
export function simulate(scenario: Scenario, overrides: Partial<Config> = {}) {
  const c = { ...defaults, ...overrides };
  if (
    !Number.isInteger(c.rate) ||
    c.rate < 1 ||
    !Number.isInteger(c.slots) ||
    c.slots < 1 ||
    !Number.isFinite(c.deadline) ||
    c.deadline < 500
  )
    throw Error("invalid config");
  const bucket = new Bucket(c.rate);
  const breaker = new Breaker();
  const rows: RequestLog[] = [];
  const queue: { at: number; fn: () => void }[] = [];
  // Equal-time events keep their insertion order.
  const schedule = (at: number, fn: () => void) => queue.push({ at, fn });
  let primaryBusy = 0,
    backupBusy = 0,
    extra = 4,
    now = 0;
  const broken = () =>
    scenario === "both" ||
    scenario === "outage" ||
    scenario === "slow" ||
    scenario === "stream"
      ? now >= 500 && now < 3100
      : false;
  for (let i = 0; i < 12; i++) {
    const arrival = scenario === "burst" ? Math.floor(i / 6) * 2000 : i * 450;
    const row: RequestLog = {
      id: i + 1,
      arrival,
      duration: 0,
      result: "failed",
      spans: [],
      evidence: (i + 1) % 4 !== 0,
      primary: 0,
      backup: 0,
    };
    rows.push(row);
    const remaining = () => arrival + c.deadline - now;
    const span = (label: string, why: string, start = now) =>
      row.spans.push({
        label,
        why,
        start: start - arrival,
        end: now - arrival,
      });
    const finish = (result: Outcome) => {
      row.result = result;
      row.duration = now - arrival;
    };
    const fallback = () => {
      if (c.degrade && row.evidence && remaining() >= 50) {
        const start = now;
        schedule(now + 50, () => {
          span("只读降级", "返回已校验的活动政策原文，明确标记简版。", start);
          finish("source");
        });
      } else {
        span(
          "停止服务",
          !c.degrade
            ? "简版已关闭。"
            : !row.evidence
              ? "缺少适用的有效快照，不能猜测政策。"
              : "不足 50 ms，已无时间读取原文。",
        );
        finish("failed");
      }
    };
    const backup = () => {
      const reason = !c.backup
        ? "备用模型关闭。"
        : remaining() < 550
          ? "剩余时间不足 550 ms。"
          : backupBusy >= 2
            ? "备用的两个位置已满。"
            : row.primary && extra === 0
              ? "四次额外尝试额度已用完。"
              : "";
      if (reason) {
        span("跳过备用", reason);
        fallback();
        return;
      }
      // A direct reroute before a primary call is not an extra attempt.
      if (row.primary) extra--;
      const fail = broken() && scenario === "both";
      const start = now;
      backupBusy++;
      row.backup++;
      schedule(now + (fail ? 160 : 500), () => {
        backupBusy--;
        span(
          "备用模型",
          fail ? "共享出口返回 503。" : "通过契约校验，返回完整答案。",
          start,
        );
        if (fail) fallback();
        else finish("backup");
      });
    };
    const primary = () => {
      if (primaryBusy >= c.slots) {
        span("并发隔离", "主池已满，不继续排队。");
        backup();
        return;
      }
      const ticket = c.breaker
        ? breaker.take(now)
        : {
            trial: false,
            complete: (_ok: boolean, _at: number) => "熔断已关闭",
          };
      if (!ticket) {
        span("熔断跳过", "冷却或探测中，未向主模型发请求。");
        backup();
        return;
      }
      const fault = broken();
      const streaming = fault && scenario === "stream";
      const work = !fault
        ? 320
        : scenario === "slow"
          ? 1800
          : streaming
            ? 360
            : 160;
      const timeout = Math.min(900, remaining() - 50);
      const start = now;
      const partial = streaming && timeout > 150;
      primaryBusy++;
      row.primary++;
      schedule(now + Math.min(work, timeout), () => {
        primaryBusy--;
        const ok = !fault && work <= timeout;
        const status = ticket.complete(ok, now);
        const message = partial
          ? "已输出首段，随后中断"
          : work > timeout
            ? "超时，假定底层已取消"
            : ok
              ? "完成生成"
              : "上游 503";
        span(
          ticket.trial ? "半开探测" : "主模型",
          message + " · " + status,
          start,
        );
        if (ok) {
          finish("primary");
          return;
        }
        if (partial) {
          span("停止拼接", "标记回答不完整，等待用户发起独立重试。");
          finish("partial");
          return;
        }
        backup();
      });
    };
    schedule(arrival, () => {
      if (!bucket.admit(now)) {
        span("入口限流", "模拟服务容量不足，快速拒绝并计入可用性损失。");
        finish("refused");
        return;
      }
      schedule(now + 100, () => {
        span(
          "检索与准入",
          row.evidence
            ? "通过准入，另有有效简版快照。"
            : "通过准入，本次只有在线检索证据，不能使用简版。",
          arrival,
        );
        primary();
      });
    });
  }
  while (queue.length) {
    queue.sort((a, b) => a.at - b.at);
    const event = queue.shift()!;
    now = event.at;
    event.fn();
  }
  return { rows, metrics: summarize(rows) };
}
