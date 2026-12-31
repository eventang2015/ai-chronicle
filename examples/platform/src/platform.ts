import {
  Module,
  Injectable,
  Inject,
  ForbiddenException,
  ConflictException,
  BadRequestException,
  type DynamicModule,
} from "@nestjs/common";
import { DB, type Database, type Query } from "./db";
import { QUEUE, type Queue, type Job } from "./queue";

export type Actor = { tenant: string; actor: string };
type Run = {
  tenant: string;
  id: string;
  ticket: string;
  rev: number;
  actor: string;
  state: string;
  result: string | null;
};
type Release = { rev: number; tool: string; kb: string; tariff: string };
export const HOLD = 12;

@Injectable()
export class Policy {
  async allows(q: Query, p: Actor, ticket: string) {
    const rows = await q(
      `SELECT 1 FROM member_access m JOIN tickets t
    ON (t.tenant,t.owner_id)=(m.tenant,m.actor)
    WHERE m.tenant=$1 AND m.actor=$2 AND m.enabled AND t.ticket=$3 FOR SHARE OF m,t`,
      [p.tenant, p.actor, ticket],
    );
    return rows.length === 1;
  }
}
@Injectable()
export class Catalog {
  async resolve(q: Query, tenant: string, rev?: number) {
    const [r] = await q<Release>(
      `SELECT r.rev,r.kb,r.tool,r.tariff FROM registry a
     JOIN releases r ON r.tenant=a.tenant AND r.rev=COALESCE($2::integer,a.active)
     WHERE a.tenant=$1`,
      [tenant, rev ?? null],
    );
    if (!r) throw new ConflictException("release missing");
    return r;
  }
}
@Injectable()
export class Knowledge {
  async read(q: Query, tenant: string, kb: string) {
    const [d] = await q<{ body: string }>(
      "SELECT body FROM documents WHERE tenant=$1 AND kb=$2",
      [tenant, kb],
    );
    return d?.body;
  }
}
@Injectable()
export class ModelGateway {
  // Synchronous deterministic fixture only. Never put real network calls in this transaction.
  primaryHealthy = true;
  draft(body: string, tariff: string) {
    if (tariff !== "v1") throw Error("unsupported tariff");
    const [inputPrice, outputPrice] = this.primaryHealthy ? [2, 8] : [3, 10];
    const input = 1200,
      output = 400;
    const charge =
      Math.ceil((input * inputPrice + output * outputPrice) / 1000) + 2;
    if (charge > HOLD) throw Error("reservation exceeded");
    return {
      input,
      output,
      charge,
      model: this.primaryHealthy ? "primary" : "backup",
      body,
    };
  }
}
@Module({
  providers: [Policy, Catalog, Knowledge, ModelGateway],
  exports: [Policy, Catalog, Knowledge, ModelGateway],
})
class CapabilityModule {}

@Injectable()
export class Runs {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly policy: Policy,
    private readonly catalog: Catalog,
  ) {}
  // The trusted caller supplies verified tenant and actor. They are not request body fields.
  async submit(p: Actor, id: string, ticket: string) {
    if (!/^[a-zA-Z0-9-]{1,48}$/.test(id) || !/^T[0-9]{1,8}$/.test(ticket))
      throw new BadRequestException("invalid request");
    return this.db.transaction(async (q) => {
      if (!(await this.policy.allows(q, p, ticket)))
        throw new ForbiddenException();
      const release = await this.catalog.resolve(q, p.tenant);
      const created = await q<Run>(
        `INSERT INTO runs(tenant,id,ticket,actor,rev,state)
      VALUES($1,$2,$3,$4,$5,'queued') ON CONFLICT(tenant,id) DO NOTHING RETURNING *`,
        [p.tenant, id, ticket, p.actor, release.rev],
      );
      if (!created.length) {
        const [old] = await q<Run>(
          "SELECT * FROM runs WHERE tenant=$1 AND id=$2",
          [p.tenant, id],
        );
        if (!old || old.actor !== p.actor || old.ticket !== ticket)
          throw new ConflictException("id reused");
        return old;
      }
      const rows = await q(
        `UPDATE wallet SET available=available-$2,held=held+$2
       WHERE tenant=$1 AND available>=$2 RETURNING tenant`,
        [p.tenant, HOLD],
      );
      if (!rows.length) throw new ConflictException("budget");
      await q("INSERT INTO outbox(tenant,id) VALUES($1,$2)", [p.tenant, id]);
      return created[0];
    });
  }
}

@Injectable()
export class Relay {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(QUEUE) private readonly queue: Queue,
  ) {}
  async flush() {
    const jobs = await this.db.transaction((q) =>
      q<Job>(
        "SELECT tenant,id FROM outbox WHERE NOT sent ORDER BY tenant,id LIMIT 32",
      ),
    );
    for (const job of jobs) {
      await this.queue.publish(job);
      await this.db.transaction((q) =>
        q("UPDATE outbox SET sent=true WHERE tenant=$1 AND id=$2", [
          job.tenant,
          job.id,
        ]),
      );
    }
    return jobs.length;
  }
}

@Injectable()
export class Processor {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly policy: Policy,
    private readonly catalog: Catalog,
    private readonly knowledge: Knowledge,
    private readonly gateway: ModelGateway,
  ) {}
  async consume(job: Job) {
    return this.db.transaction(async (q) => {
      const key = [job.tenant, job.id];
      const [run] = await q<Run>(
        "SELECT * FROM runs WHERE tenant=$1 AND id=$2 FOR UPDATE",
        key,
      );
      if (!run) throw Error("unknown job");
      if (run.state !== "queued") return "duplicate";
      const release = await this.catalog.resolve(q, run.tenant, run.rev);
      const allowed =
        release.tool === "ticket.read" &&
        (await this.policy.allows(q, run, run.ticket));
      const body = allowed
        ? await this.knowledge.read(q, run.tenant, release.kb)
        : null;
      const draft = body ? this.gateway.draft(body, release.tariff) : null;
      if (draft) {
        await q(
          `INSERT INTO usage_ledger(tenant,id,model,tariff,input_tokens,output_tokens,charge)
       VALUES($1,$2,$3,$4,$5,$6,$7)`,
          [
            ...key,
            draft.model,
            release.tariff,
            draft.input,
            draft.output,
            draft.charge,
          ],
        );
      }
      const charge = draft?.charge ?? 0;
      const settled = await q(
        `UPDATE wallet SET available=available+$2-$3,held=held-$2,spent=spent+$3
      WHERE tenant=$1 AND held>=$2 RETURNING tenant`,
        [run.tenant, HOLD, charge],
      );
      if (!settled.length) throw Error("missing hold");
      const state = draft ? "succeeded" : "rejected";
      await q("UPDATE runs SET state=$3,result=$4 WHERE tenant=$1 AND id=$2", [
        ...key,
        state,
        draft?.body ?? null,
      ]);
      return state;
    });
  }
}
@Injectable()
export class Worker {
  constructor(
    @Inject(QUEUE) private readonly queue: Queue,
    private readonly processor: Processor,
  ) {}
  async once() {
    const message = await this.queue.take();
    if (!message) return "idle";
    const result = await this.processor.consume(message.job);
    await message.ack();
    return result;
  }
}
@Module({})
export class PlatformModule {
  static register(db: Database, queue: Queue): DynamicModule {
    return {
      module: PlatformModule,
      imports: [CapabilityModule],
      providers: [
        { provide: DB, useValue: db },
        { provide: QUEUE, useValue: queue },
        Runs,
        Relay,
        Processor,
        Worker,
      ],
      exports: [Runs, Relay, Worker],
    };
  }
}
