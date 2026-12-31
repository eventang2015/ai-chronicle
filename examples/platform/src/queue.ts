import Redis from "ioredis";
export type Job = { tenant: string; id: string };
export interface Queue {
  publish(job: Job): Promise<void>;
  take(): Promise<{ job: Job; ack: () => Promise<void> } | null>;
  close(): Promise<void>;
}
export const QUEUE = Symbol("delivery");
export class LocalQueue implements Queue {
  private readonly items: Job[] = [];
  async publish(job: Job) {
    this.items.push({ ...job });
  }
  async take() {
    const job = this.items[0];
    if (!job) return null;
    return {
      job,
      ack: async () => {
        if (this.items[0] === job) this.items.shift();
      },
    };
  }
  async close() {}
}
// One group and one dedicated stream per deployment. Poll pending work before new work.
export class StreamQueue implements Queue {
  private readonly group = "workers";
  private readonly key = "chronicle:platform:v1";
  private cursor = "0-0";
  constructor(
    private readonly client: Redis,
    private readonly consumer: string,
  ) {}
  async init() {
    try {
      await this.client.xgroup("CREATE", this.key, this.group, "0", "MKSTREAM");
    } catch (e) {
      if (!(e instanceof Error && e.message.includes("BUSYGROUP"))) throw e;
    }
  }
  async publish(job: Job) {
    await this.client.xadd(this.key, "*", "tenant", job.tenant, "id", job.id);
  }
  async take() {
    const claimed = await this.client.xautoclaim(
      this.key,
      this.group,
      this.consumer,
      60000,
      this.cursor,
      "COUNT",
      1,
    );
    this.cursor = String(claimed[0]);
    let entry = (claimed[1] as [string, string[]][])[0];
    if (!entry) {
      const rows = (await this.client.xreadgroup(
        "GROUP",
        this.group,
        this.consumer,
        "COUNT",
        1,
        "STREAMS",
        this.key,
        ">",
      )) as [string, [string, string[]][]][] | null;
      if (!rows?.[0]?.[1]?.length) return null;
      entry = rows[0][1][0];
    }
    const [mid, fields] = entry;
    const values = new Map<string, string>();
    for (let i = 0; i < fields.length; i += 2)
      values.set(fields[i], fields[i + 1]);
    const tenant = values.get("tenant"),
      id = values.get("id");
    if (!tenant || !id) throw Error("invalid delivery");
    return {
      job: { tenant, id },
      ack: async () => {
        await this.client.xack(this.key, this.group, mid);
      },
    };
  }
  async close() {
    this.client.disconnect();
  }
}
