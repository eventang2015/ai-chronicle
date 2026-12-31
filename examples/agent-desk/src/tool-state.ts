// Shared between the real Worker and the static replay.
export type Progress = {
  order_get?: { item: string };
  shipping_get?: { tracking: string; shipping: "delivered" | "moving" };
  return_apply?: { receipt: string; existing: boolean };
};
export function after(goal: "track" | "damage", facts: Progress) {
  if (!facts.order_get || !facts.shipping_get) return "lookup";
  if (goal === "track") return "done";
  if (facts.shipping_get.shipping !== "delivered") return "blocked";
  return facts.return_apply ? "done" : "review";
}
