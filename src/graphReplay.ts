import {
  nextRead,
  resumeMode,
} from "../examples/agent-desk/src/graph-route.ts";
export type Engine = "graph" | "manual";
export type Scenario = "damage" | "track" | "moving" | "empty";
type Stage =
  | "first"
  | "second"
  | "retrieve"
  | "compose"
  | "review"
  | "approved"
  | "lost"
  | "rejected"
  | "blocked"
  | "done";
export type Replay = {
  engine: Engine;
  scenario: Scenario;
  stage: Stage;
  history: string[];
  mode: string;
  writes: number;
  attempts: number;
  rebuilt: boolean;
};
export function begin(
  engine: Engine = "graph",
  scenario: Scenario = "damage",
): Replay {
  return {
    engine,
    scenario,
    stage: "first",
    mode: engine === "graph" ? "start" : "lookup",
    writes: 0,
    attempts: 0,
    rebuilt: false,
    history: [],
  };
}
export type Action = "next" | "restart" | "approve" | "reject" | "drop";
export function step(s: Replay, action: Action): Replay {
  const graph = s.engine === "graph",
    track = s.scenario === "track";
  function move(
    stage: Stage,
    label: string,
    patch: Partial<Replay> = {},
  ): Replay {
    return { ...s, stage, ...patch, history: [...s.history, label] };
  }
  switch (s.stage) {
    case "first":
      return action === "next"
        ? move(
            "second",
            track
              ? "0.5B → shipping_get · B-3366"
              : "1.5B → order_get · " +
                  (s.scenario === "moving" ? "键盘" : "便携音箱"),
          )
        : s;
    case "second": {
      if (action !== "next") return s;
      const target = nextRead(
        track ? "track" : "damage",
        true,
        s.scenario === "moving" ? "moving" : "delivered",
      );
      if (target === "read") return s;
      const stage = target === "retrieve" && !graph ? "review" : target;
      return move(
        stage,
        track
          ? "策略 → order_get · 保温杯"
          : "策略 → shipping_get · " +
              (s.scenario === "moving" ? "在途" : "已签收"),
        { mode: stage === "review" ? "review" : s.mode },
      );
    }
    case "retrieve":
      return action !== "next"
        ? s
        : s.scenario === "empty"
          ? move("blocked", "retrieve · 无可用证据")
          : move("compose", "retrieve · returns.md #1");
    case "compose":
      return action === "next"
        ? move("review", "compose · 1.5B 生成草稿", { mode: "interrupt" })
        : s;
    case "review": {
      if (action === "restart" && !s.rebuilt)
        return move("review", "重建两台 Worker · 保留待审状态", {
          rebuilt: true,
          mode: graph ? resumeMode(true, true, true) : "review",
        });
      if (action !== "approve" && action !== "reject") return s;
      const approval = action === "approve";
      return move(
        approval ? "approved" : "rejected",
        approval ? "主管 ann · 批准" : "主管 ann · 拒绝",
        {
          mode: graph
            ? resumeMode(true, true, true, approval ? "approved" : "rejected")
            : "decision",
        },
      );
    }
    case "approved": {
      if (action === "drop")
        return move("lost", "return_apply · 已写入，确认丢失", {
          mode: "retry",
          writes: 1,
          attempts: 1,
        });
      return action === "next"
        ? move("done", "return_apply · 登记完成", { writes: 1, attempts: 1 })
        : s;
    }
    case "lost":
      return action === "next"
        ? move("done", "return_apply · 复用原回执", {
            mode: graph ? resumeMode(true, true, false) : "retry",
            attempts: 2,
          })
        : s;
    default:
      return s;
  }
}
export function example() {
  let s = begin();
  for (let i = 0; i < 4; i++) s = step(s, "next");
  return s;
}
