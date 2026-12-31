import { models, Fault, type Model, type Route } from "./frames";
type Slot = { model: Model; release: (cool?: boolean) => void };
type Waiter = {
  order: Model[];
  grant: (slot: Slot) => void;
  reject: (e: Error) => void;
  signal: AbortSignal;
  cancel: () => void;
};
export class Slots {
  private active = new Set<Model>();
  private until = new Map<Model, number>();
  private waiting: Waiter[] = [];
  private turn = 0;
  constructor(
    private readonly limit = 4,
    private readonly cooldown = 6000,
  ) {}
  state() {
    return {
      active: [...this.active],
      waiting: this.waiting.length,
      cooling: models.filter(
        (m) => (this.until.get(m) ?? 0) > performance.now(),
      ),
    };
  }
  take(route: Route, signal: AbortSignal, skip?: Model): Promise<Slot> {
    if (signal.aborted) return Promise.reject(new Fault(504));
    const first =
      route === "balanced" ? this.turn % 2 : route === "fast" ? 0 : 1;
    const order = [models[first], models[1 - first]].filter((m) => m !== skip);
    if (this.waiting.length >= this.limit)
      return Promise.reject(new Fault(429));
    if (route === "balanced" && !skip) this.turn++;
    return new Promise((grant, reject) => {
      const entry: Waiter = {
        order,
        signal,
        grant,
        reject,
        cancel: () => {
          this.waiting = this.waiting.filter((w) => w !== entry);
          reject(new Fault(504));
          this.drain();
        },
      };
      signal.addEventListener("abort", entry.cancel, { once: true });
      this.waiting.push(entry);
      this.drain();
    });
  }
  private drain() {
    for (const w of [...this.waiting]) {
      const candidates = w.order.filter(
        (m) => (this.until.get(m) ?? 0) <= performance.now(),
      );
      const model = candidates.find((m) => !this.active.has(m));
      if (!model && candidates.length) continue;
      this.waiting.splice(this.waiting.indexOf(w), 1);
      w.signal.removeEventListener("abort", w.cancel);
      if (!model) {
        w.reject(new Fault(503));
        continue;
      }
      this.active.add(model);
      let released = false;
      w.grant({
        model,
        release: (cool = false) => {
          if (released) return;
          released = true;
          this.active.delete(model);
          if (cool) this.until.set(model, performance.now() + this.cooldown);
          this.drain();
        },
      });
    }
  }
}
