import { within, type Database } from "./db";
import type { Inference } from "./inference";
import { callStep, StepError } from "./tool-client";
import { after, type Flow } from "./tool-contract";

export async function claim(db: Database, tenant: string) {
  return within(db, tenant, async (q) => {
    const [row] = await q<Flow>(
      `WITH candidate AS (
   SELECT id FROM tool_flows WHERE tenant=$1 ${process.env.DESK_GRAPH === "1" ? "AND engine='manual'" : ""} AND state IN ('lookup','approved') AND due<=clock_timestamp()
   ORDER BY due,id LIMIT 1 FOR UPDATE SKIP LOCKED
  ) UPDATE tool_flows f SET lease=gen_random_uuid(),due=clock_timestamp()+interval '45 seconds',attempts=attempts+1
    FROM candidate c WHERE f.tenant=$1 AND f.id=c.id RETURNING f.*`,
      [tenant],
    );
    return row;
  });
}
export async function finish(
  db: Database,
  f: Flow,
  step?: Awaited<ReturnType<typeof callStep>>,
  stage = "limit",
) {
  return within(db, f.tenant, async (q) => {
    const [locked] = await q(
      "SELECT 1 FROM tool_flows WHERE tenant=$1 AND id=$2 AND lease=$3 AND rev=$4 AND due>clock_timestamp() FOR UPDATE",
      [f.tenant, f.id, f.lease, f.rev],
    );
    if (!locked) return false;
    const facts = { ...f.facts };
    let state = f.state,
      attempts = f.attempts;
    let event: object = { error: "step_unavailable", stage, attempt: attempts };
    if (step) {
      Object.assign(facts, { [step.tool]: step.fact });
      state = after(f.goal, facts);
      event = {
        tool: step.tool,
        catalog: step.catalog,
        model: step.model,
        attempt: attempts,
        state,
      };
      attempts = 0;
    } else if (attempts >= 3) {
      // The remote commit could have succeeded before the response was lost.
      const [proof] = await q<{ receipt: string }>(
        "SELECT receipt FROM return_requests WHERE tenant=$1 AND flow_id=$2",
        [f.tenant, f.id],
      );
      if (proof && f.state === "approved") {
        facts.return_apply = { receipt: proof.receipt, existing: true };
        state = "done";
        event = { reconciled: true };
      } else state = "failed";
    }
    await q(
      `UPDATE tool_flows SET facts=$3,state=$4,trace=trace||$5::jsonb,rev=rev+1,
   attempts=$6,lease=NULL,due=clock_timestamp()+($7::int*interval '1 second') WHERE tenant=$1 AND id=$2`,
      [
        f.tenant,
        f.id,
        JSON.stringify(facts),
        state,
        JSON.stringify([event]),
        attempts,
        attempts ? 2 ** Math.min(3, attempts) : 0,
      ],
    );
    return true;
  });
}
export function startTools(db: Database, inference: Inference) {
  let running: Promise<void> | undefined;
  async function tick() {
    for (const tenant of db.scopes!) {
      const f = await claim(db, tenant);
      if (!f) continue;
      let step, stage;
      if (f.attempts <= 3) {
        try {
          step = await callStep(f, inference);
        } catch (error) {
          stage = error instanceof StepError ? error.stage : "transport";
        }
      }
      await finish(db, f, step, stage);
    }
  }
  const timer = setInterval(() => {
    if (!running)
      running = tick()
        .catch(() => console.warn("tool poll unavailable"))
        .finally(() => {
          running = undefined;
        });
  }, 400);
  return async () => {
    clearInterval(timer);
    await running;
  };
}
