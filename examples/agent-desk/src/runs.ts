import { within } from "./db";
import {
  Inject,
  Injectable,
  Module,
  ConflictException,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import { DB, type Database, type Query } from "./db";

export type Profile = { tenant: string; actor: string };
export type Key = { tenant: string; id: string };
export type Run = Key & {
  ticket: string;
  actor: string;
  state: "queued" | "running" | "failed" | "review" | "approved" | "rejected";
  rev: number;
  attempt: number;
  draft: string | null;
  reviewer: string | null;
  expired: boolean;
  kb_snapshot?: string;
  citations?: unknown[];
};
export const HOLD = 12,
  FEE = 8,
  LIMIT = 3;

@Injectable()
export class Store {
  constructor(@Inject(DB) readonly db: Database) {}
  async get(q: Query, k: Key, lock = false) {
    const [r] = await q<Run>(
      `SELECT *,lease_until<=clock_timestamp() AS expired FROM runs
   WHERE tenant=$1 AND id=$2 ${lock ? "FOR UPDATE" : ""}`,
      [k.tenant, k.id],
    );
    if (!r) throw new NotFoundException("run");
    return r;
  }
  async enabled(q: Query, p: Profile, role: string) {
    const rows = await q(
      "SELECT 1 FROM members WHERE tenant=$1 AND actor=$2 AND role=$3 AND enabled FOR SHARE",
      [p.tenant, p.actor, role],
    );
    return rows.length === 1;
  }
  async authorize(q: Query, p: Profile, role: string) {
    if (!(await this.enabled(q, p, role))) throw new ForbiddenException();
  }
  async log(q: Query, k: Key, event: string, who = "worker") {
    await q("INSERT INTO events(tenant,id,event,who) VALUES($1,$2,$3,$4)", [
      k.tenant,
      k.id,
      event,
      who,
    ]);
  }
}
@Injectable()
export class Runs {
  constructor(private readonly store: Store) {}
  submit(p: Profile, id: string, ticket: string) {
    return within(this.store.db, p.tenant, async (q) => {
      await this.store.authorize(q, p, "agent");
      const params = [p.tenant, id, ticket, p.actor];
      const created = await q(
        `INSERT INTO runs(tenant,id,ticket,actor,rev,state)
    SELECT t.tenant,$2,t.id,$4,r.rev,'queued' FROM tickets t JOIN releases r USING(tenant)
    WHERE t.tenant=$1 AND t.id=$3 AND r.active
    ON CONFLICT (tenant,id) DO NOTHING RETURNING id`,
        params,
      );
      const run = await this.store.get(q, { tenant: p.tenant, id });
      if (run.actor !== p.actor || run.ticket !== ticket)
        throw new ConflictException("id reused");
      if (created.length) {
        const changed = await q(
          `UPDATE tenants SET available=available-$2,held=held+$2
     WHERE tenant=$1 AND available>=$2 RETURNING tenant`,
          [p.tenant, HOLD],
        );
        if (!changed.length) throw new ConflictException("budget");
        await q("INSERT INTO outbox(tenant,id) VALUES($1,$2)", [p.tenant, id]);
        await this.store.log(q, run, "queued", p.actor);
      }
      return { id, state: run.state, rev: run.rev };
    });
  }
  view(p: Profile, id: string) {
    return within(this.store.db, p.tenant, async (q) => {
      const r = await this.store.get(q, { tenant: p.tenant, id }, true);
      await this.store.authorize(
        q,
        p,
        p.actor === r.actor ? "agent" : "reviewer",
      );
      const events = await q(
        "SELECT event,who,at FROM events WHERE tenant=$1 AND id=$2 ORDER BY seq",
        [p.tenant, id],
      );
      const [charge] = await q(
        "SELECT points FROM ledger WHERE tenant=$1 AND id=$2",
        [p.tenant, id],
      );
      return {
        id,
        ticket: r.ticket,
        rev: r.rev,
        state: r.state,
        attempt: r.attempt,
        draft: r.draft,
        reviewer: r.reviewer,
        points: charge?.points ?? 0,
        ...(r.kb_snapshot
          ? { snapshot: r.kb_snapshot, citations: r.citations }
          : {}),
        events,
      };
    });
  }
  decide(p: Profile, id: string, decision: "approved" | "rejected") {
    return within(this.store.db, p.tenant, async (q) => {
      await this.store.authorize(q, p, "reviewer");
      const r = await this.store.get(q, { tenant: p.tenant, id }, true);
      if (r.state === decision && r.reviewer === p.actor)
        return { id, state: r.state };
      if (r.state !== "review" || r.actor === p.actor)
        throw new ConflictException("not reviewable");
      await q(
        "UPDATE runs SET state=$3,reviewer=$4 WHERE tenant=$1 AND id=$2",
        [p.tenant, id, decision, p.actor],
      );
      await this.store.log(q, r, decision, p.actor);
      return { id, state: decision };
    });
  }
  overview(p: Profile) {
    return within(this.store.db, p.tenant, async (q) => {
      await this.store.authorize(q, p, "reviewer");
      const [wallet] = await q(
        "SELECT available,held,spent FROM tenants WHERE tenant=$1",
        [p.tenant],
      );
      const states = await q(
        "SELECT state,count(*)::int AS count FROM runs WHERE tenant=$1 GROUP BY state ORDER BY state",
        [p.tenant],
      );
      const [backlog] = await q(
        `SELECT count(*)::int AS pending,coalesce(max(deliveries),0) AS max_deliveries,
     coalesce(floor(extract(epoch FROM now()-min(created_at))),0)::int AS oldest_seconds
     FROM outbox JOIN runs USING(tenant,id) WHERE tenant=$1`,
        [p.tenant],
      );
      return { wallet, states, backlog };
    });
  }
}
@Module({ providers: [Store, Runs], exports: [Store, Runs] })
export class RunsModule {}
