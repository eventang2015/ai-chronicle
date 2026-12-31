// Run with Node.js 26. Two separate SQLite databases stand in for separate services.
// The writer exits between committed transactions. No external calls or real data.
import { DatabaseSync } from "node:sqlite";
import { spawnSync } from "node:child_process";
import { mkdtempSync, unlinkSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";

function run(dir: string, stage: string) {
  const app = new DatabaseSync(join(dir, "app.sqlite"));
  const provider = new DatabaseSync(join(dir, "provider.sqlite"));
  try {
    if (stage === "init") {
      app.exec(`
     CREATE TABLE task(id TEXT PRIMARY KEY, slot TEXT NOT NULL, receipt TEXT);
     CREATE TABLE outbox(op TEXT PRIMARY KEY, ticket TEXT NOT NULL REFERENCES task(id), slot TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0);
     BEGIN IMMEDIATE;
     INSERT INTO task(id,slot) VALUES('A','PM');
     INSERT INTO outbox(op,ticket,slot) VALUES('A-01','A','PM');
     COMMIT;
    `);
      provider.exec(
        "CREATE TABLE appointment(id INTEGER PRIMARY KEY, op TEXT NOT NULL UNIQUE, ticket TEXT NOT NULL, slot TEXT NOT NULL)",
      );
      return;
    }
    const job = app.prepare("SELECT * FROM outbox WHERE op=?").get("A-01");
    assert.ok(job);
    const { op, slot, ticket } = job;
    const find = () =>
      provider.prepare("SELECT * FROM appointment WHERE op=?").get(op);
    if (stage === "check") {
      const result = app
        .prepare("SELECT receipt FROM task WHERE id=?")
        .get(ticket);
      assert.equal(result?.receipt, "R1");
      assert.equal(job.done, 1);
      assert.equal(
        provider.prepare("SELECT count(*) AS n FROM appointment").get()?.n,
        1,
      );
      return;
    }
    if (job.done === 1) {
      console.log("回执已保存，跳过投递");
      return;
    }
    if (stage === "before") process.exit(75);
    let row = find();
    if (!row) {
      // The unique constraint and the business effect share one atomic insert.
      provider
        .prepare(
          "INSERT INTO appointment(op,ticket,slot) VALUES(?,?,?) ON CONFLICT(op) DO NOTHING",
        )
        .run(op, ticket, slot);
      if (stage === "after") process.exit(75);
      row = find();
      console.log("按原号投递");
    } else console.log("查回已有预约");
    assert.ok(row);
    assert.equal(row.ticket, ticket);
    assert.equal(row.slot, slot);
    app.exec("BEGIN IMMEDIATE");
    const saved = app
      .prepare(
        "UPDATE task SET receipt=? WHERE id=? AND slot=? AND receipt IS NULL",
      )
      .run("R" + row.id, ticket, slot);
    assert.equal(saved.changes, 1);
    assert.equal(
      app.prepare("UPDATE outbox SET done=1 WHERE op=? AND done=0").run(op)
        .changes,
      1,
    );
    app.exec("COMMIT");
  } finally {
    app.close();
    provider.close();
  }
}
function exercise(fault: "before" | "after") {
  const dir = mkdtempSync(join(tmpdir(), "chronicle-resume-"));
  function worker(stage: string, expected = 0) {
    const child = spawnSync(
      process.execPath,
      [import.meta.filename, "worker", dir, stage],
      { encoding: "utf8", timeout: 12000, windowsHide: true },
    );
    if (child.error) throw child.error;
    assert.equal(child.status, expected, child.stderr);
    if (child.stdout.trim()) console.log(child.stdout.trim());
  }
  try {
    console.log(fault === "before" ? "投递前中断" : "预约提交后中断");
    worker("init");
    worker(fault, 75);
    worker("resume");
    worker("resume");
    worker("check");
    console.log("已核验 1 张预约，回执 R1");
  } finally {
    for (const file of ["app.sqlite", "provider.sqlite"]) {
      try {
        unlinkSync(join(dir, file));
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      }
    }
    rmdirSync(dir);
  }
}
if (process.argv[2] === "worker") run(process.argv[3], process.argv[4]);
else {
  exercise("before");
  exercise("after");
}
