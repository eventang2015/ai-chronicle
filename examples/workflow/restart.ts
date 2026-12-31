// Single trusted, local demo. Snapshot only at a clean pause, not while a graph is running.
// MemorySaver's storage layout is version-specific. Use a database saver in production.
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
  rmdirSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { serialize, deserialize } from "node:v8";
import {
  Command,
  END,
  interrupt,
  MemorySaver,
  START,
  StateGraph,
  StateSchema,
} from "@langchain/langgraph";
import * as z from "zod";

const mode = process.argv[2];
if (mode === "start" || mode === "resume") {
  const file = process.argv[3];
  const saver = new MemorySaver();
  if (mode === "resume") {
    const saved = deserialize(readFileSync(file));
    saver.storage = saved.storage;
    saver.writes = saved.writes;
  }
  const schema = new StateSchema({
    order: z.string(),
    approved: z.boolean().optional(),
  });
  const graph = new StateGraph(schema)
    .addNode("review", (s) => ({
      approved: z.boolean().parse(interrupt({ order: s.order })),
    }))
    .addEdge(START, "review")
    .addEdge("review", END)
    .compile({ checkpointer: saver });
  const config = { configurable: { thread_id: "exchange:restart" } };
  if (mode === "start") {
    await graph.invoke({ order: "O17" }, config);
    const snap = await graph.getState(config);
    if (snap.next[0] !== "review") throw Error("expected review");
    writeFileSync(
      file,
      serialize({ storage: saver.storage, writes: saver.writes }),
      { flag: "wx", mode: 0o600 },
    );
    console.log("paused", snap.values.order, snap.next);
  } else {
    const resumed = await graph.invoke(new Command({ resume: true }), config);
    const snap = await graph.getState(config);
    if (!resumed.approved || resumed.order !== "O17" || snap.next.length)
      throw Error("resume failed");
    console.log("approved", resumed.order, snap.next);
  }
} else {
  const dir = mkdtempSync(join(tmpdir(), "chronicle-restart-"));
  const file = join(dir, "own-snapshot.bin");
  try {
    for (const phase of ["start", "resume"]) {
      execFileSync(
        process.execPath,
        [fileURLToPath(import.meta.url), phase, file],
        { stdio: "inherit", windowsHide: true },
      );
    }
  } finally {
    if (existsSync(file)) unlinkSync(file);
    rmdirSync(dir);
  }
}
