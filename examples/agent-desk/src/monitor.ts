import { randomUUID } from "node:crypto";
import type { Runs } from "./runs";
import type { IncomingMessage, ServerResponse } from "node:http";
export function metrics({
  backlog,
  states,
  wallet,
}: Awaited<ReturnType<Runs["overview"]>>) {
  const gauges: Record<string, unknown> = {
    desk_outbox_pending: backlog.pending,
    desk_oldest_pending_seconds: backlog.oldest_seconds,
    desk_held_points: wallet.held,
  };
  const lines = Object.entries(gauges).flatMap(([name, value]) => [
    "# TYPE " + name + " gauge",
    name + " " + Number(value),
  ]);
  lines.push("# TYPE desk_runs gauge");
  for (const state of [
    "queued",
    "running",
    "failed",
    "review",
    "approved",
    "rejected",
  ])
    lines.push(
      'desk_runs{state="' +
        state +
        '"} ' +
        Number(states.find((r) => r.state === state)?.count ?? 0),
    );
  return lines.join("\n") + "\n";
}
export function accessLog(
  req: IncomingMessage & {
    route?: { path: string };
    profile?: { tenant: string };
  },
  res: ServerResponse,
  next: () => void,
) {
  const at = performance.now(),
    requestId = randomUUID();
  res.setHeader("X-Request-Id", requestId);
  res.once("finish", () =>
    console.log(
      JSON.stringify({
        event: "http",
        requestId,
        route: req.route?.path ?? "unmatched",
        tenant: req.profile?.tenant,
        status: res.statusCode,
        ms: Math.round(performance.now() - at),
      }),
    ),
  );
  next();
}
