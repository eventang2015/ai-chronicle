import { Queue, Worker } from "bullmq";
import Redis from "ioredis";
import type { Key } from "./runs";
export const BUS = Symbol("desk-bus");
type Handler = (k: Key) => Promise<void>;
export interface Bus {
  start(handle: Handler): void;
  publish(key: Key): Promise<void>;
  lookup(key: string): Promise<string | null>;
  remember(key: string, doc: string): Promise<void>;
  close(): Promise<void>;
}
export class LocalBus implements Bus {
  private handle?: Handler;
  private docs = new Map<string, string>();
  start(h: Handler) {
    this.handle = h;
  }
  async publish(key: Key) {
    if (!this.handle) throw Error("no worker");
    await this.handle(key);
  }
  async lookup(key: string) {
    return this.docs.get(key) ?? null;
  }
  async remember(key: string, doc: string) {
    this.docs.set(key, doc);
  }
  async close() {
    this.docs.clear();
  }
}
export class RedisBus implements Bus {
  private readonly queue: Queue<Key>;
  private readonly cache: Redis;
  private worker?: Worker<Key>;
  private readonly connection: { host: string; password?: string };
  constructor(host: string, password?: string) {
    this.connection = { host, password };
    this.queue = new Queue<Key>("desk-drafts", {
      connection: { host, password, maxRetriesPerRequest: 1 },
    });
    this.cache = new Redis({
      host,
      password,
      maxRetriesPerRequest: 1,
      commandTimeout: 1000,
    });
    this.queue.on("error", () => console.warn("producer unavailable"));
    this.cache.on("error", () => console.warn("cache unavailable"));
  }
  start(h: Handler) {
    this.worker = new Worker<Key>("desk-drafts", (job) => h(job.data), {
      connection: { ...this.connection, maxRetriesPerRequest: null },
      concurrency: 4,
    });
    this.worker.on("error", () => console.warn("worker disconnected"));
    this.worker.on("failed", (job) => console.warn("delivery failed", job?.id));
  }
  async publish(k: Key) {
    await this.queue.add("draft", k, {
      attempts: 2,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: 100,
      removeOnFail: 100,
    });
  }
  async lookup(key: string) {
    return this.cache.get(key).catch(() => null);
  }
  async remember(key: string, doc: string) {
    await this.cache.set(key, doc, "EX", 60).catch(() => null);
  }
  async close() {
    await this.worker?.close();
    await this.queue.close();
    this.cache.disconnect();
  }
}
