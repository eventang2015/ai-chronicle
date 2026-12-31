import {
  admit,
  amount,
  holds,
  type Capability,
} from "../examples/agent-desk/src/tariff.ts";
export type Scenario = "normal" | "low" | "fallback" | "cut";
export function replay(scenario: Scenario, limit: number, completion = 20) {
  let charged = 0,
    reserved = 0,
    nanos = 0,
    blocked = false;
  const rows: {
    name: string;
    status: string;
    need: number;
    before: number;
    cost: number;
    detail: string;
  }[] = [];
  function attempt(
    task: Capability,
    name: string,
    input: number,
    output = 0,
    unknown = false,
  ) {
    if (blocked) return;
    const before = limit - charged - reserved,
      need = holds[task];
    const ok = admit(rows.length, charged + reserved, task, 300, limit);
    const cost =
      ok && !unknown
        ? amount(task, { kind: "tokens", input, output, units: 0 })
        : 0;
    if (!ok) blocked = true;
    else if (unknown) reserved += need;
    else {
      charged += input + output;
      nanos += cost;
    }
    rows.push({
      name,
      before,
      need,
      cost,
      status: !ok ? "429 拒绝" : unknown ? "待核对" : "已结算",
      detail: !ok
        ? "未调用模型"
        : unknown
          ? "未收到用量"
          : input + " 输入" + (output ? " + " + output + " 输出" : ""),
    });
  }
  attempt("embed", "BGE · 向量化", 25);
  attempt("rerank", "BGE · 重排", 220);
  if (scenario === "fallback") attempt("generate", "Qwen 0.5B", 0, 0, true);
  attempt("generate", "Qwen 1.5B", 91, completion, scenario === "cut");
  return {
    rows,
    charged,
    reserved,
    nanos,
    blocked,
    remaining: limit - charged - reserved,
  };
}
