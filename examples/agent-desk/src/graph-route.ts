// The checkpoint adapter and the static lesson share these pure decisions.
export function nextRead(
  goal: "damage" | "track",
  item: boolean,
  shipping?: "delivered" | "moving",
) {
  if (!item || !shipping) return "read";
  if (goal === "track") return "done";
  return shipping === "delivered" ? "retrieve" : "blocked";
}
export function resumeMode(
  exists: boolean,
  next: boolean,
  paused: boolean,
  decision?: string,
) {
  if (!exists) {
    if (decision) throw Error("checkpoint missing for decision");
    return "start";
  }
  if (!next) return "publish";
  if (!paused) return "continue";
  if (!decision) return "wait";
  if (!["approved", "rejected"].includes(decision))
    throw Error("invalid decision");
  return "resume";
}
