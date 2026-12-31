import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { Pool } from "pg";
import { within, type Database } from "./db";
import {
  advance,
  compileDesk,
  type Decision,
  type GraphPorts,
} from "./desk-graph";
import { callStep, StepError } from "./tool-client";
import type { Flow } from "./tool-contract";
import type { Inference } from "./inference";
import type { Knowledge } from "./retrieval";
type Job = Flow & { graph_snapshot: string };
type Hooks = { afterWrite?: () => void };
export class GraphWorker {
  private readonly pool: Pool;
  private readonly saver: PostgresSaver;
  constructor(
    private db: Database,
    private inference: Inference,
    private kb: Knowledge,
    password: string,
  ) {
    this.pool = new Pool({
      host: "db",
      database: "desk_checkpoints",
      user: "desk_graph",
      password,
      max: 5,
      connectionTimeoutMillis: 5000,
      statement_timeout: 10000,
    });
    this.saver = new PostgresSaver(this.pool);
  }
  async setup() {
    const c = await this.pool.connect();
    try {
      // Both replicas may start together. Serialize schema setup on a dedicated session.
      await c.query("SELECT pg_advisory_lock(3500,0)");
      await this.saver.setup();
    } finally {
      c.release(true);
    }
  }
  private ports(f: Job, hooks: Hooks): GraphPorts {
    return {
      read: (facts) => callStep({ ...f, facts }, this.inference),
      retrieve: async (snapshot) => {
        if (snapshot !== f.graph_snapshot) throw Error("snapshot mismatch");
        const result = await this.kb.search(f.tenant, "破损退换", snapshot);
        return result.evidence.map((x) => ({
          ref: x.ref,
          line: x.line_no,
          body: x.body,
        }));
      },
      draft: (manual) =>
        this.inference.draft({
          tenant: f.tenant,
          subject: "破损退换",
          manual,
          route: "quality",
        }),
      apply: async () => {
        if (f.state !== "approved" || !f.reviewer || f.actor === f.reviewer)
          throw Error("approval required");
        const { tool, fact } = await callStep(f, this.inference);
        if (tool !== "return_apply" || !("receipt" in fact))
          throw Error("missing receipt");
        hooks.afterWrite?.();
        return fact;
      },
    };
  }
  async once(tenant: string, hooks: Hooks = {}) {
    // Keep the session lock through graph execution but hold no business transaction during inference.
    const [candidate] = await within(this.db, tenant, (q) =>
      q<{ id: string }>(
        `SELECT id FROM tool_flows WHERE tenant=$1 AND graph_pending AND due<=clock_timestamp() ORDER BY due,id LIMIT 1`,
        [tenant],
      ),
    );
    if (!candidate) return;
    const c = await this.pool.connect();
    try {
      const key = tenant + ":" + candidate.id;
      if (
        !(
          await c.query(
            "SELECT pg_try_advisory_lock(3501,hashtext($1)) AS acquired",
            [key],
          )
        ).rows[0].acquired
      )
        return;
      const [f] = await within(this.db, tenant, (q) =>
        q<Job>(
          `UPDATE tool_flows SET lease=gen_random_uuid(),attempts=attempts+1,due=clock_timestamp()+interval '120 seconds'
     WHERE tenant=$1 AND id=$2 AND graph_pending AND due<=clock_timestamp() RETURNING *`,
          [tenant, candidate.id],
        ),
      );
      if (!f) return;
      let result: Awaited<ReturnType<typeof advance>>;
      try {
        if (f.attempts > 3) throw Error("attempt limit");
        const decision: Decision | undefined =
          f.state === "approved" || f.state === "rejected"
            ? f.state
            : undefined;
        const graph = compileDesk(this.ports(f, hooks), this.saver);
        result = await advance(
          graph,
          { tenant, id: f.id, goal: f.goal, snapshot: f.graph_snapshot },
          decision,
        );
      } catch (error) {
        const stage = error instanceof StepError ? error.stage : "graph";
        console.warn(
          JSON.stringify({
            event: "graph_retry",
            stage,
            attempt: f.attempts,
            kind: error instanceof Error ? error.name : "unknown",
          }),
        );
        await this.retry(f, stage);
        return "retry";
      }
      const { values, mode, paused, checkpoint } = result;
      const state = paused ? "review" : values.outcome;
      const detail = {
        checkpoint,
        mode,
        paused,
        evidence: values.evidence,
        draft: values.draft,
        events: values.events,
      };
      const event = { checkpoint, mode, state, attempt: f.attempts };
      const saved = await within(this.db, tenant, (q) =>
        q(
          `UPDATE tool_flows SET
   graph_pending=false,state=$5,facts=$6,graph_detail=$7,trace=trace||$8::jsonb,
   attempts=0,rev=rev+1,lease=NULL,due=now()
   WHERE tenant=$1 AND id=$2 AND lease=$3 AND rev=$4 AND due>clock_timestamp() RETURNING id`,
          [
            tenant,
            f.id,
            f.lease,
            f.rev,
            state,
            JSON.stringify(values.facts),
            JSON.stringify(detail),
            JSON.stringify([event]),
          ],
        ),
      );
      return saved.length ? state : "stale";
    } finally {
      c.release(true);
    }
  }
  private async retry(f: Job, stage: string) {
    await within(this.db, f.tenant, async (q) => {
      const [row] = await q(
        "SELECT 1 FROM tool_flows WHERE tenant=$1 AND id=$2 AND lease=$3 AND rev=$4 AND due>clock_timestamp() FOR UPDATE",
        [f.tenant, f.id, f.lease, f.rev],
      );
      if (!row) return;
      const again = f.attempts < 3;
      let state = again ? f.state : "failed";
      const event: Record<string, unknown> = { stage, attempt: f.attempts };
      if (!again && f.state === "approved") {
        const [proof] = await q<{ receipt: string }>(
          "SELECT receipt FROM return_requests WHERE tenant=$1 AND flow_id=$2",
          [f.tenant, f.id],
        );
        if (proof) {
          state = "done";
          f.facts.return_apply = { receipt: proof.receipt, existing: true };
          event.reconciled = true;
        }
      }
      await q(
        `UPDATE tool_flows SET graph_pending=$3,state=$4,facts=$5,lease=NULL,rev=rev+1,
    trace=trace||$6::jsonb,due=clock_timestamp()+($7::int*interval '1 second') WHERE tenant=$1 AND id=$2`,
        [
          f.tenant,
          f.id,
          again,
          state,
          JSON.stringify(f.facts),
          JSON.stringify([event]),
          again ? 2 ** f.attempts : 0,
        ],
      );
    });
  }
  start() {
    let pending: Promise<void> | undefined;
    const poll = async () => {
      for (const tenant of this.db.scopes!) await this.once(tenant);
    };
    const timer = setInterval(() => {
      if (!pending)
        pending = poll()
          .catch(() => console.warn("graph poll unavailable"))
          .finally(() => {
            pending = undefined;
          });
    }, 500);
    return async () => {
      clearInterval(timer);
      await pending;
      await this.close();
    };
  }
  close() {
    return this.saver.end();
  }
}
