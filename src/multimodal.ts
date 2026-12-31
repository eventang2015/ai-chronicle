export type Reading = "E17" | "E71" | "unclear";
export type Case = {
  step: number;
  offset: number;
  photo: Reading;
  manual: boolean;
};
export const presets: [string, Case][] = [
  ["证据齐全", { step: 250, offset: 0, photo: "unclear", manual: true }],
  ["抽帧遗漏", { step: 1000, offset: 0, photo: "unclear", manual: true }],
  ["读数冲突", { step: 250, offset: 0, photo: "E71", manual: true }],
  ["手册过期", { step: 250, offset: 0, photo: "E17", manual: false }],
];
export const duration = 6000;
export const alarm = (ms: number) => ms >= 2250 && ms < 2550;
export function sample(step: number, offset: number) {
  if (
    !Number.isInteger(step) ||
    step < 50 ||
    step > duration ||
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset >= step
  )
    throw new RangeError("invalid frame grid");
  const frames: number[] = [];
  for (let at = offset; at < duration; at += step) frames.push(at);
  return frames;
}

// Rankings stand in for two retrievers. Pages are scoped before rank fusion.
const pages = [
  { id: "P9 · p.12", model: "P9", rev: 3, code: "E17", meaning: "其他机型" },
  { id: "P8 · p.04", model: "P8", rev: 2, code: "E17", meaning: "旧条目" },
  { id: "P8 · p.09", model: "P8", rev: 3, code: "E71", meaning: "检查纸盒" },
  { id: "P8 · p.12", model: "P8", rev: 3, code: "E17", meaning: "检查出纸口" },
  {
    id: "P8 · p.07",
    model: "P8",
    rev: 3,
    code: "E05",
    meaning: "检查纸张尺寸",
  },
];
export function rankPages(current: boolean, code: string) {
  const text = code === "E71" ? [0, 1, 2, 3] : [0, 1, 2, 2, 3];
  const visual = code === "E71" ? [1, 0, 2, 4] : [1, 0, 3, 4];
  const eligible = (i: number) =>
    pages[i].model === "P8" && pages[i].rev === 3 && current;
  const ranks = [text, visual].map((list) => [
    ...new Set(list.filter(eligible)),
  ]);
  return pages
    .flatMap((page, i) => {
      const [a, b] = ranks.map((list) => list.indexOf(i) + 1);
      if (!a && !b) return [];
      const score = (a ? 1 / (10 + a) : 0) + (b ? 1 / (10 + b) : 0);
      return [{ ...page, a, b, score }];
    })
    .sort((x, y) => y.score - x.score);
}
type State = "unseen" | "conflict" | "missing" | "match";
export function inspect(c: Case) {
  const frames = sample(c.step, c.offset),
    hits = frames.filter(alarm);
  const photo = c.photo === "unclear" ? null : c.photo;
  const video = hits.length ? "E17" : null;
  const conflict = !!(video && photo && video !== photo);
  const code = conflict ? null : (video ?? photo);
  const ranked = code ? rankPages(c.manual, code) : [];
  const page = ranked.find((p) => p.code === code);
  const state: State = conflict
    ? "conflict"
    : !code
      ? "unseen"
      : !page
        ? "missing"
        : "match";
  const [title, message] = {
    conflict: [
      "请复核原图",
      "照片为 E71，录像为 E17。核对拍摄时间和设备，确认是否属于同一次报警。",
    ],
    unseen: [
      "请补充证据",
      "照片模糊，抽样帧没有显示代码。回看原片或请客户补拍屏幕。",
    ],
    missing: [
      "请转人工核验",
      "已获得读数，但当前没有适用的有效手册条目。不能借用 P9 或过期的 P8 手册。",
    ],
    match: [
      "已定位手册",
      code +
        " · " +
        (page?.meaning ?? "") +
        "。引用 " +
        (page?.id ?? "") +
        "（第 3 版）。这是待核对的手册提示，不能证明设备故障原因。",
    ],
  }[state];
  return {
    frames,
    hits,
    video,
    photo,
    code,
    ranked,
    page,
    state,
    title,
    message,
  };
}

export type Interrupt = { flush: boolean; guard: boolean };
// One audio chunk per slot. A user interruption at 320 ms always stops active playback.
export function replay({ flush, guard }: Interrupt) {
  let turn = 1;
  const pending: { turn: number; text: string }[] = [];
  const trace: { ms: number; event: string; detail: string; stale: boolean }[] =
    [];
  function log(ms: number, event: string, detail: string, stale = false) {
    trace.push({ ms, event, detail, stale });
  }
  function receive(ms: number, from: number, text: string) {
    if (guard && from !== turn) {
      log(ms, "丢弃迟到分片", text);
      return;
    }
    pending.push({ turn: from, text });
    log(ms, "音频入队", text);
  }
  function play(ms: number) {
    const job = pending.shift();
    if (job)
      log(
        ms,
        job.turn === turn ? "播放新轮" : "误播旧音频",
        job.text,
        job.turn !== turn,
      );
  }
  receive(210, 1, "P9 的手册");
  turn++;
  if (flush) pending.length = 0;
  log(320, "客户打断", "是 P8" + (flush ? " · 停播并清队" : " · 只停当前声音"));
  receive(370, 1, "第九页");
  receive(480, 2, "好的，确认是 P8");
  for (let t = 500; pending.length; t += 160) play(t);
  const stale = trace.filter((t) => t.stale).length;
  const first = trace.find((t) => t.event === "播放新轮")!.ms;
  return { trace, stale, first, delay: first - 320 };
}
