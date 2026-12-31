import { strict as assert } from "node:assert";
import { setTimeout as sleep } from "node:timers/promises";
export async function exercise(url: string, id: string) {
  const path = "/v1/runs/" + id;
  async function request(who: string, route: string, body?: object) {
    const response = await fetch(url + route, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        "X-Demo-User": who,
        "Idempotency-Key": id,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw Error(route + " returned " + response.status);
    return response.json();
  }
  for (let i = 0; i < 2; i++)
    await request("alice", "/v1/runs", { ticket: "T2" });
  for (let i = 0; i < 100; i++) {
    const status = await request("alice", path);
    if (status.state === "failed") throw Error("draft failed");
    if (status.state === "review" || status.state === "approved") {
      await request("ann", path + "/decision", { decision: "approved" });
      const final = await request("alice", path);
      assert.equal(final.state, "approved");
      assert.equal(final.points, 8);
      assert.equal(
        final.events.filter((e: { event: string }) => e.event === "approved")
          .length,
        1,
      );
      console.log(final);
      console.log(await request("ann", "/v1/overview"));
      return;
    }
    await sleep(200);
  }
  throw Error("not ready within polling budget");
}
