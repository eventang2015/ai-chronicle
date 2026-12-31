import { qualityIssues, UnusableDraft } from "./quality";
import { Inference } from "./inference";
import { within } from "./db";
import { Inject, Injectable, Module } from "@nestjs/common";
import {
  FEE,
  HOLD,
  LIMIT,
  Store,
  RunsModule,
  type Key,
  type Run,
} from "./runs";
import { BUS, type Bus } from "./transport";
import type { Query } from "./db";

@Injectable()
export class DraftAgent {
  constructor(
    private readonly store: Store,
    private readonly inference: Inference,
    @Inject(BUS) private readonly bus: Bus,
  ) {}
  async generate(run: Run) {
    // Deterministic failure fixtures. Only the read-only ticket tool is available.
    if (
      !this.inference.enabled &&
      (run.ticket === "T3" || (run.ticket === "T2" && run.attempt === 1))
    )
      throw Error("simulated timeout");
    const cacheKey = "desk:v1:manual:" + run.tenant + ":" + run.rev;
    const cached = await this.bus.lookup(cacheKey);
    const { subject, manual } = await within(
      this.store.db,
      run.tenant,
      async (q) => {
        const [t] = await q<{ subject: string }>(
          "SELECT subject FROM tickets WHERE tenant=$1 AND id=$2",
          [run.tenant, run.ticket],
        );
        if (!t) throw Error("missing ticket");
        if (cached) return { subject: t.subject, manual: cached };
        const [doc] = await q<{ manual: string }>(
          "SELECT manual FROM releases WHERE tenant=$1 AND rev=$2",
          [run.tenant, run.rev],
        );
        if (!doc) throw Error("missing manual");
        return { subject: t.subject, manual: doc.manual };
      },
    );
    if (!cached) await this.bus.remember(cacheKey, manual);
    if (this.inference.enabled) {
      const result = await this.inference.draft({
        subject,
        manual,
        route: run.ticket === "T1" ? "fast" : "quality",
      });
      console.log(
        JSON.stringify({
          event: "generated",
          tenant: run.tenant,
          run: run.id,
          model: result.model,
          modelAttempt: result.attempt,
          businessAttempt: run.attempt,
        }),
      );
      const issues = qualityIssues(manual, result.text);
      if (issues.length) {
        console.warn(
          JSON.stringify({
            event: "quality_rejected",
            tenant: run.tenant,
            run: run.id,
            issues,
          }),
        );
        throw new UnusableDraft();
      }
      return result.text;
    }
    return subject + " · " + manual;
  }
}

@Injectable()
export class Processor {
  constructor(
    private readonly store: Store,
    private readonly agent: DraftAgent,
  ) {}
  private async settle(q: Query, r: Run, draft: string | null) {
    const fee = draft ? FEE : 0;
    const status = draft ? "review" : "failed";
    if (fee)
      await q("INSERT INTO ledger(tenant,id,points) VALUES($1,$2,$3)", [
        r.tenant,
        r.id,
        fee,
      ]);
    const changed = await q(
      `UPDATE tenants SET available=available+$2-$3,held=held-$2,spent=spent+$3
    WHERE tenant=$1 AND held>=$2 RETURNING tenant`,
      [r.tenant, HOLD, fee],
    );
    if (changed.length !== 1) throw Error("missing reservation");
    await q(
      "UPDATE runs SET state=$3,draft=$4,lease_until=NULL WHERE tenant=$1 AND id=$2",
      [r.tenant, r.id, status, draft],
    );
    await q("DELETE FROM outbox WHERE tenant=$1 AND id=$2", [r.tenant, r.id]);
    await this.store.log(q, r, status);
  }
  async claim(k: Key) {
    return within(this.store.db, k.tenant, async (q) => {
      const r = await this.store.get(q, k, true);
      if (r.state !== "queued" && !(r.state === "running" && r.expired))
        return null;
      if (r.attempt >= LIMIT || !(await this.store.enabled(q, r, "agent"))) {
        await this.settle(q, r, null);
        return null;
      }
      await q(
        `UPDATE runs SET state='running',attempt=attempt+1,
      lease_until=clock_timestamp()+interval '30 seconds' WHERE tenant=$1 AND id=$2`,
        [k.tenant, k.id],
      );
      await this.store.log(q, k, "started");
      return this.store.get(q, k);
    });
  }
  async complete(claim: Run, draft: string | null, retry = true) {
    return within(this.store.db, claim.tenant, async (q) => {
      const r = await this.store.get(q, claim, true);
      if (r.state !== "running" || r.attempt !== claim.attempt || r.expired)
        return "stale";
      if (!(await this.store.enabled(q, r, "agent"))) draft = null;
      else if (draft === null && retry && r.attempt < LIMIT) {
        await q(
          "UPDATE runs SET state='queued',lease_until=NULL WHERE tenant=$1 AND id=$2",
          [r.tenant, r.id],
        );
        await q("UPDATE outbox SET next_at=now() WHERE tenant=$1 AND id=$2", [
          r.tenant,
          r.id,
        ]);
        await this.store.log(q, r, "retry");
        return "retry";
      }
      await this.settle(q, r, draft);
      return draft ? "review" : "failed";
    });
  }
  async consume(k: Key) {
    const claim = await this.claim(k);
    if (!claim) return;
    let draft: string | null = null;
    let retry = true;
    try {
      draft = await this.agent.generate(claim);
    } catch (err) {
      retry = !(err instanceof UnusableDraft);
      console.warn(
        JSON.stringify({
          event: "draft unavailable",
          tenant: k.tenant,
          id: k.id,
          attempt: claim.attempt,
        }),
      );
    }
    // SQL errors must propagate. A failed commit is not a failed model call.
    const result = await this.complete(claim, draft, retry);
    if (this.store.db.scopes)
      console.log(
        JSON.stringify({
          event: "execution",
          tenant: k.tenant,
          run: k.id,
          attempt: claim.attempt,
          result,
        }),
      );
  }
}
@Injectable()
export class Relay {
  constructor(
    private readonly store: Store,
    @Inject(BUS) private readonly bus: Bus,
  ) {}
  async tick() {
    const db = this.store.db;
    const jobs: Key[] = [];
    for (const tenant of db.scopes ?? [""]) {
      jobs.push(
        ...(await within(db, tenant, (q) =>
          q<Key>(`WITH picked AS (
     SELECT o.tenant,o.id FROM outbox o JOIN runs r USING(tenant,id)
     WHERE o.next_at<=now() AND (r.state='queued' OR r.lease_until<=now())
     ORDER BY o.next_at,o.tenant,o.id LIMIT 16 FOR UPDATE OF o SKIP LOCKED
    ) UPDATE outbox o SET next_at=now()+interval '10 seconds',deliveries=deliveries+1
     FROM picked p WHERE o.tenant=p.tenant AND o.id=p.id RETURNING o.tenant,o.id`),
        )),
      );
    }
    for (const k of jobs) await this.bus.publish(k);
    return jobs.length;
  }
}
@Module({
  imports: [RunsModule],
  providers: [Processor, DraftAgent, Relay],
  exports: [Processor, Relay],
})
export class ExecutionModule {}
