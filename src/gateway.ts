export const policies = ["速度优先", "质量优先", "均衡轮换"] as const;
export const faults = [
  "正常",
  "小模型停机",
  "小模型首片超时",
  "小模型中途断流",
] as const;
type Segment = {
  start: number;
  end: number;
  lane: number;
  label: string;
  error: boolean;
};
type Job = {
  id: number;
  attempt: number;
  status: string;
  segments: Segment[];
  first: number | null;
  detail: string;
  skip?: number;
  deadline: number;
};
type Event = {
  time: number;
  kind: "finish" | "expire" | "retry";
  job: Job;
  lane: number;
};
// A discrete-event teaching model. No network access and no real user prompts.
export function replay(n: number, policy: number, fault: number) {
  const jobs: Job[] = Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    attempt: 0,
    status: "等待",
    first: null,
    detail: "",
    segments: [],
    deadline: 3000,
  }));
  const pending = jobs.slice(0, 6),
    busy = [false, false],
    events: Event[] = [];
  let now = 0,
    cooling = false;
  function finish(j: Job, status: string, detail: string) {
    j.status = status;
    j.detail = detail;
  }
  for (const j of jobs.slice(6))
    finish(j, "429", "两台执行，四个等待名额已满。尚未向模型发请求。");
  function dispatch() {
    for (const j of [...pending]) {
      if (now >= j.deadline) {
        pending.splice(pending.indexOf(j), 1);
        finish(j, "504", "等待达到 3 秒，退出队列。");
        continue;
      }
      const start = policy === 2 ? (j.id - 1) % 2 : policy;
      const lane = [start, 1 - start].find(
        (k) => k !== j.skip && !busy[k] && !(k === 0 && cooling),
      );
      if (lane === undefined) continue;
      pending.splice(pending.indexOf(j), 1);
      busy[lane] = true;
      j.attempt++;
      const trouble = lane === 0 ? fault : 0;
      const duration = trouble
        ? [0, 50, 5000, 900][trouble]
        : lane === 0
          ? 600
          : 1400;
      if (trouble !== 1 && trouble !== 2)
        j.first = now + (lane === 0 ? 150 : 400);
      j.segments.push({
        start: now,
        end: now + duration,
        lane,
        error: Boolean(trouble),
        label: trouble ? faults[trouble] : lane === 0 ? "0.5B" : "1.5B",
      });
      events.push({ time: now + duration, job: j, kind: "finish", lane });
    }
  }
  dispatch();
  for (const job of pending)
    events.push({ time: job.deadline, job, kind: "expire", lane: -1 });
  while (events.length) {
    events.sort((a, b) => a.time - b.time);
    const { time, kind, job: j, lane } = events.shift()!;
    now = time;
    if (kind === "retry") {
      if (pending.length >= 4) finish(j, "429", "再次准入时等待区已满。");
      else {
        j.deadline = now + 3000;
        pending.push(j);
        events.push({ time: j.deadline, job: j, kind: "expire", lane: -1 });
      }
    } else if (kind === "finish") {
      busy[lane] = false;
      if (lane === 0 && fault) {
        cooling = true;
        if (j.first !== null)
          finish(
            j,
            "中断",
            "已经交付部分正文，终止本次流，不拼接其他模型的回答。",
          );
        else {
          j.skip = 0;
          events.push({ time: now + 100, kind: "retry", job: j, lane: -1 });
        }
      } else
        finish(
          j,
          "完成",
          j.attempt === 2
            ? "首次失败时还没有发出正文。退避 100 毫秒后，换另一台完成。"
            : "第一次取得许可的模型完成生成。首选忙时可直接交给空闲实例。",
        );
    }
    dispatch();
  }
  return jobs;
}
