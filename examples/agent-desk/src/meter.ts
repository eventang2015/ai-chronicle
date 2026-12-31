import { Fault } from "./frames";
import { within, type Database, type Query } from "./db";
import {
  admit,
  amount,
  holds,
  tariff,
  type Usage,
  type Capability,
} from "./tariff";
export type Dispatch = {
  tenant: string;
  task: Capability;
  provider: "local" | "openai" | "cohere";
  model: string;
};
export type Report = (usage: Usage) => void;
export interface Meter {
  run<T>(d: Dispatch, action: (report: Report) => Promise<T>): Promise<T>;
}
export const unmetered: Meter = { run: (_, action) => action(() => {}) };
export async function summary(q: Query, tenant: string) {
  return q(
    `SELECT capability,provider,model,tariff,unit_kind,
 count(*)::int attempts,count(*) FILTER (WHERE state='settled')::int settled,
 count(*) FILTER (WHERE state='pending')::int pending,count(*) FILTER (WHERE state='unknown')::int unknown,
 count(*) FILTER (WHERE outcome='failed')::int failed,
 coalesce(sum(input_tokens),0)::bigint AS input_tokens,coalesce(sum(output_tokens),0)::bigint AS output_tokens,
 coalesce(sum(units),0)::bigint AS units,coalesce(sum(nanos),0)::bigint AS nanos,
 coalesce(sum(held) FILTER (WHERE state<>'settled'),0)::bigint AS reserved
 FROM model_usage WHERE tenant=$1 AND started>=date_trunc('day',now(),'UTC')
 GROUP BY capability,provider,model,tariff,unit_kind ORDER BY capability,provider,model,tariff,unit_kind`,
    [tenant],
  );
}
export class PgMeter implements Meter {
  constructor(
    readonly db: Database,
    readonly rpm = 300,
    readonly daily = 1000000,
  ) {
    if (![rpm, daily].every((n) => Number.isSafeInteger(n) && n > 0))
      throw Error("invalid limits");
  }
  private reserve(d: Dispatch) {
    return within(this.db, d.tenant, async (q) => {
      await q("SELECT pg_advisory_xact_lock(3600,$1::int)", [
        d.tenant.charCodeAt(0),
      ]);
      const [row] = await q<{ rpm: number; used: string }>(
        `WITH stamp AS (SELECT clock_timestamp() AS t)
   SELECT count(*) FILTER(WHERE started>t-interval '60 seconds')::int AS rpm,
   coalesce(sum(CASE WHEN state='settled' THEN input_tokens+output_tokens ELSE held END)
    FILTER (WHERE started>=date_trunc('day',t,'UTC')),0)::bigint AS used
   FROM model_usage CROSS JOIN stamp WHERE tenant=$1 AND started>=least(date_trunc('day',t,'UTC'),t-interval '60 seconds')`,
        [d.tenant],
      );
      if (!admit(row.rpm, Number(row.used), d.task, this.rpm, this.daily))
        throw new Fault(429);
      const [entry] = await q<{ id: string }>(
        "INSERT INTO model_usage(tenant,capability,provider,model,held,tariff) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",
        [d.tenant, d.task, d.provider, d.model, holds[d.task], tariff],
      );
      return entry.id;
    });
  }
  async run<T>(
    d: Dispatch,
    action: (report: Report) => Promise<T>,
  ): Promise<T> {
    const id = await this.reserve(d);
    let usage: Usage | undefined,
      ok = false;
    try {
      const value = await action((u) => {
        if (usage) throw Error("duplicate usage");
        amount(d.task, u);
        usage = { ...u };
      });
      ok = true;
      return value;
    } finally {
      const u = usage;
      const rows = await within(this.db, d.tenant, (q) =>
        q(
          `UPDATE model_usage SET state=$3,input_tokens=$4,output_tokens=$5,
    units=$6,unit_kind=$7,nanos=$8,outcome=$9 WHERE tenant=$1 AND id=$2 AND state='pending' RETURNING id`,
          [
            d.tenant,
            id,
            u ? "settled" : "unknown",
            u?.input ?? null,
            u?.output ?? null,
            u?.units ?? null,
            u?.kind ?? null,
            u ? amount(d.task, u) : null,
            ok ? "ok" : "failed",
          ],
        ),
      );
      if (rows.length !== 1) throw Error("missing reservation");
    }
  }
}
