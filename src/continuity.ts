// All times are synthetic business days. The withdrawal flag applies at read time.
export type View = { day: number; known: number; revoked: boolean };
export const views: [string, View][] = [
  ["单次例外", { day: 2, known: 2, revoked: false }],
  ["当时所知", { day: 4, known: 4, revoked: false }],
  ["补录更正", { day: 4, known: 5, revoked: false }],
  ["撤回偏好", { day: 4, known: 5, revoked: true }],
];
type Period = [number, number];
type Entry = { id: string; value: string; valid: Period; recorded: Period };
const facts: Entry[] = [
  { id: "M1", value: "上午", valid: [1, Infinity], recorded: [1, 5] },
  { id: "M2", value: "上午", valid: [1, 3], recorded: [5, Infinity] },
  { id: "M3", value: "晚间", valid: [3, Infinity], recorded: [5, Infinity] },
];
const contains = ([left, right]: Period, x: number) => left <= x && x < right;
export function view({ day, known, revoked }: View) {
  if (![day, known].every((d) => Number.isInteger(d) && d >= 2 && d <= 6))
    throw new RangeError("day");
  const candidates = revoked
    ? []
    : facts.filter((f) => contains(f.recorded, known));
  const selected = candidates.filter((f) => contains(f.valid, day));
  const chosen = selected.length === 1 ? selected[0] : null;
  const version = revoked ? 3 : known >= 5 ? 2 : 1;
  return {
    candidates,
    chosen,
    version,
    suggestion: chosen?.value ?? "请询问",
    ticket: "下午",
    reason: revoked
      ? "停止读取默认偏好，要求按新单重新询问。A 单的确认记录单独保存。"
      : known < 5
        ? "尚未看到第 5 天的更正。A 单的下午选择只对这张单生效。"
        : day < 3
          ? "更正从第 3 天生效，此前仍使用原偏好。"
          : "第 5 天已补录更正，从第 3 天起采用新偏好。A 单的当次选择不变。",
  };
}
export function canCommit(v: View, captured: number) {
  return !v.revoked && view(v).version === captured;
}
export const breaks = ["投递之前", "回执丢失", "查询超时", "已存回执"] as const;
export type Fault = (typeof breaks)[number];
export type Decision = "done" | "save" | "send" | "wait";
export function decide(
  local: boolean,
  remote: "found" | "absent" | "unknown",
  keyValid: boolean,
): Decision {
  if (local) return "done";
  if (remote === "found") return "save";
  if (remote === "absent" && keyValid) return "send";
  return "wait";
}
// The observer sees actual effects. The worker sees only the response to its query.
export function restore(fault: Fault, unsafe = false, keyValid = true) {
  const appointments = new Map<string, string>();
  const log: { step: string; note: string; count: number; saved: boolean }[] =
    [];
  const original = "A-01";
  let saved = false;
  function send(id: string) {
    if (!appointments.has(id))
      appointments.set(id, "R" + (42 + appointments.size));
    return appointments.get(id)!;
  }
  function record(step: string, note: string) {
    log.push({ step, note, count: appointments.size, saved });
  }
  record("本地提交", "同一次事务写入 A 单下午意图和待发消息，操作号 A-01。");
  if (fault !== "投递之前") {
    const receipt = send(original);
    saved = fault === "已存回执";
    record(
      "预约服务",
      "已创建 " +
        receipt +
        (saved ? "，本地也已保存回执。" : "，本地尚未保存回执。"),
    );
  }
  record("执行中断", "原进程退出。新进程读取待办记录，使用同一笔业务意图。");
  const remote =
    fault === "查询超时"
      ? "unknown"
      : appointments.has(original)
        ? "found"
        : "absent";
  const action = unsafe && !saved ? "replace" : decide(saved, remote, keyValid);
  if (action === "replace") {
    const receipt = send("A-02");
    saved = true;
    record(
      "另发新单",
      "错误示范：未核对原操作，换用 A-02 创建 " + receipt + "。",
    );
  } else if (action === "done") {
    record("复用结果", "本地已保存 R42，跳过查询和投递。");
  } else if (action === "wait") {
    record(
      "待核对",
      remote === "unknown"
        ? "查询超时，不能确认原单结果。保留 A-01，稍后核对。"
        : "原键保护已失效，暂停自动投递并转人工核对。",
    );
  } else if (action === "save") {
    saved = true;
    record("补记回执", "按 A-01 查到 R42，补记成功并关闭待发记录。");
  } else {
    const receipt = send(original);
    saved = true;
    record(
      "原号投递",
      "确认尚未创建且去重有效，用 A-01 发送，保存 " + receipt + "。",
    );
  }
  return {
    log,
    action,
    saved,
    count: appointments.size,
    outcome:
      appointments.size > 1
        ? "重复预约"
        : !saved
          ? "等待核对"
          : action === "replace"
            ? "更换了操作号"
            : "已核实一张预约",
  };
}
