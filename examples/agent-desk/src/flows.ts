import {
  Injectable,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { Store, type Profile } from "./runs";
import { within } from "./db";
import type { Flow } from "./tool-contract";

@Injectable()
export class Flows {
  constructor(private readonly store: Store) {}
  private active() {
    if (process.env.DESK_TOOLS !== "1" || !this.store.db.scopes)
      throw new NotFoundException();
  }
  async start(
    p: Profile,
    id: string,
    orderId: string,
    goal: Flow["goal"],
    engine: "manual" | "graph" = "manual",
  ) {
    const enabled = process.env.DESK_GRAPH === "1";
    if (engine === "graph" && !enabled) throw new NotFoundException();
    this.active();
    return within(this.store.db, p.tenant, async (q) => {
      await this.store.authorize(q, p, "agent");
      const [order] = await q(
        "SELECT 1 FROM shop_orders WHERE tenant=$1 AND order_id=$2",
        [p.tenant, orderId],
      );
      if (!order) throw new NotFoundException();
      if (enabled)
        await q(
          "INSERT INTO tool_flows(tenant,id,actor,order_id,goal,engine) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING",
          [p.tenant, id, p.actor, orderId, goal, engine],
        );
      else
        await q(
          "INSERT INTO tool_flows(tenant,id,actor,order_id,goal) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
          [p.tenant, id, p.actor, orderId, goal],
        );
      const [f] = await q<Flow & { engine?: string }>(
        "SELECT * FROM tool_flows WHERE tenant=$1 AND id=$2",
        [p.tenant, id],
      );
      if (
        (f.engine ?? "manual") !== engine ||
        f.order_id !== orderId ||
        f.goal !== goal ||
        f.actor !== p.actor
      )
        throw new ConflictException();
      return { id, state: f.state, rev: f.rev };
    });
  }
  async view(p: Profile, id: string) {
    this.active();
    return within(this.store.db, p.tenant, async (q) => {
      const [f] = await q(
        "SELECT id,actor,order_id,goal,state,rev,attempts,reviewer,facts,trace" +
          (process.env.DESK_GRAPH === "1"
            ? ",engine,graph_pending,graph_snapshot,graph_detail"
            : "") +
          " FROM tool_flows WHERE tenant=$1 AND id=$2",
        [p.tenant, id],
      );
      if (!f) throw new NotFoundException();
      return f;
    });
  }
  async decide(
    p: Profile,
    id: string,
    rev: number,
    decision: "approved" | "rejected",
  ) {
    this.active();
    return within(this.store.db, p.tenant, async (q) => {
      await this.store.authorize(q, p, "reviewer");
      const [r] = await q(
        `UPDATE tool_flows SET reviewer=$3,state=$4,rev=rev+1,due=now(),trace=trace||$6::jsonb
    WHERE tenant=$1 AND id=$2 AND actor<>$3 AND state='review' AND rev=$5 RETURNING id,state,rev`,
        [
          p.tenant,
          id,
          p.actor,
          decision,
          rev,
          JSON.stringify([{ decision, by: p.actor, rev }]),
        ],
      );
      if (!r) throw new ConflictException();
      return r;
    });
  }
}
