// Node 26, TypeScript 5.9. A fixed trusted exercise, not an arbitrary repo executor.
import ts from "typescript";
import { strict as assert } from "node:assert";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  unlinkSync,
  rmdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import { spawnSync } from "node:child_process";
import {
  cases,
  expressions,
  propose,
  simulate,
  defaults,
  type Rule,
} from "../../src/coding.ts";

const dir = mkdtempSync(join(tmpdir(), "chronicle-agent-"));
const entry = join(dir, "checkout.ts"),
  target = join(dir, "shipping.ts"),
  suite = join(dir, "shipping.test.mjs");
const checkout = `import { freeShipping as eligible } from "./shipping.ts";
export function quote(cents:number,vip:boolean,remote:boolean){
  return eligible(cents,vip,remote) ? 0 : 800;
}
`;
const source = (
  rule: Rule,
) => `export function freeShipping(cents:number,vip:boolean,remote:boolean):boolean {
  return ${expressions[rule]};
}
`;
const tests = `import {test} from "node:test";
import assert from "node:assert/strict";
import {quote} from "./checkout.ts";
for(const c of ${JSON.stringify(cases)}) {
  test(c.id,()=>assert.equal(quote(c.cents,c.vip,c.remote),c.free?0:800));
}
`;
const read = (file: string) => readFileSync(file, "utf8");
const options: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2023,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  allowImportingTsExtensions: true,
  noEmit: true,
  strict: true,
  skipLibCheck: true,
  types: [],
};
function locate(rule: Rule) {
  const program = ts.createProgram([entry], options);
  const errors = ts
    .getPreEmitDiagnostics(program)
    .filter((d) => d.category === ts.DiagnosticCategory.Error);
  if (errors.length)
    throw Error(ts.formatDiagnostics(errors, ts.createCompilerHost(options)));
  const file = program.getSourceFile(entry)!;
  const checker = program.getTypeChecker();
  const calls: ts.CallExpression[] = [];
  function visit(n: ts.Node) {
    if (ts.isCallExpression(n)) calls.push(n);
    ts.forEachChild(n, visit);
  }
  visit(file);
  assert.equal(calls.length, 1);
  const sym = checker.getSymbolAtLocation(calls[0].expression);
  assert.ok(sym && sym.flags & ts.SymbolFlags.Alias);
  const fn = checker.getAliasedSymbol(sym).valueDeclaration;
  assert.ok(fn && ts.isFunctionDeclaration(fn) && fn.body);
  const owner = fn.getSourceFile();
  assert.equal(basename(owner.fileName), "shipping.ts");
  assert.equal(owner.text, source(rule));
  const returns = fn.body.statements.filter(ts.isReturnStatement);
  assert.equal(returns.length, 1);
  const e = returns[0].expression;
  assert.ok(e && e.getText(owner) === expressions[rule]);
  return {
    snapshot: owner.text,
    start: e.getStart(owner),
    end: e.getEnd(),
    name: fn.name?.text,
  };
}
function verify(rule: Rule) {
  assert.equal(read(entry), checkout);
  assert.equal(read(target), source(rule));
  assert.equal(read(suite), tests);
  const run = spawnSync(
    process.execPath,
    ["--test", "--test-reporter=tap", "shipping.test.mjs"],
    {
      cwd: dir,
      encoding: "utf8",
      windowsHide: true,
      timeout: 15000,
      maxBuffer: 128 * 1024,
      env: {
        NO_COLOR: "1",
        ...(process.env.SystemRoot
          ? { SystemRoot: process.env.SystemRoot }
          : {}),
      },
    },
  );
  if (run.error) throw run.error;
  const rows = [...run.stdout.matchAll(/^(not ok|ok) \d+ - (\w+)\s*$/gm)];
  assert.deepEqual(
    rows.map((m) => m[2]),
    cases.map((c) => c.id),
    run.stderr || run.stdout,
  );
  const failed = rows.filter((m) => m[1] === "not ok").map((m) => m[2]);
  assert.equal(run.status, failed.length ? 1 : 0);
  return failed;
}
function run() {
  writeFileSync(entry, checkout, { flag: "wx" });
  writeFileSync(target, source("base"), { flag: "wx" });
  writeFileSync(suite, tests, { flag: "wx" });
  let rule: Rule = "base";
  const trace: { rule: Rule; failed: string[] }[] = [];
  for (let round = 0; round <= defaults.budget; round++) {
    const ref = locate(rule);
    const failed = verify(rule);
    trace.push({ rule, failed });
    console.log(
      "checkout.quote → shipping." +
        ref.name +
        " [" +
        ref.start +
        "," +
        ref.end +
        ")",
    );
    console.log("round", round, expressions[rule], "failed", failed);
    if (!failed.length) break;
    const next = propose(rule, failed);
    if (
      round === defaults.budget ||
      !next ||
      trace.some((t) => t.rule === next)
    )
      throw Error("handoff");
    const current = read(target);
    assert.equal(current, ref.snapshot, "stale snapshot");
    const updated =
      current.slice(0, ref.start) + expressions[next] + current.slice(ref.end);
    assert.equal(updated, source(next), "unexpected edit");
    writeFileSync(target, updated);
    rule = next;
  }
  assert.deepEqual(
    trace,
    simulate(defaults).rounds.map(({ rule, failed }) => ({ rule, failed })),
  );
  assert.equal(trace.at(-1)?.failed.length, 0);
  console.log("Verified with node:test · 6/6");
  console.log("- " + expressions.base + "\n+ " + expressions[rule]);
}
try {
  run();
} finally {
  for (const file of [entry, target, suite]) {
    try {
      unlinkSync(file);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
  }
  rmdirSync(dir);
}
