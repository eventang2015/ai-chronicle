import fs from "node:fs";
import ts from "typescript";
import vm from "node:vm";
import assert from "node:assert/strict";
const plain = JSON.parse(fs.readFileSync("src/plain.json", "utf8"));
const unique = new Set();
const links = [];
const required = [
  "背景与问题",
  "底层原理",
  "业务场景",
  "工程实践",
  "局限与取舍",
  "后续演进",
];
const samples = {},
  records = [];
for (const file of fs
  .readdirSync("src/content")
  .filter((f) => f.endsWith(".mdx"))) {
  const raw = fs
    .readFileSync("src/content/" + file, "utf8")
    .trim()
    .replaceAll("\r", "");
  const [, front, body] = raw.split(/^---$/m);
  const doc = Object.fromEntries(
    front
      .trim()
      .split("\n")
      .map((line) => {
        const i = line.indexOf(":");
        return [line.slice(0, i), JSON.parse(line.slice(i + 1))];
      }),
  );
  const { id, source, date } = doc;
  const note = plain[id];
  assert(
    Array.isArray(note) && [2, 4].includes(note.length),
    file + ": missing story or explanation",
  );
  for (const line of note) {
    assert(
      typeof line === "string" &&
        line.trim() &&
        !unique.has(line) &&
        !line.includes("占位"),
      file + ": empty or duplicate text",
    );
    unique.add(line);
  }
  assert(
    id + ".mdx" === file &&
      new URL(source).protocol === "https:" &&
      /^\d{4}-(0[1-9]|1[012])$/.test(date),
    file,
  );
  for (const key of [
    "name",
    "cn",
    "headline",
    "org",
    "intro",
    "q",
    "category",
    "kind",
    "related",
  ])
    assert(doc[key]?.length, file + ": " + key);
  for (const url of [source, doc.further?.[1]].filter(Boolean)) {
    assert(
      !/\b(undefined|null)\b/.test(url),
      file + ": invalid reference " + url,
    );
  }
  const parts = body.split(/^## /m).slice(1);
  assert.deepEqual(
    parts.map((p) => p.split("\n")[0]),
    required,
    file,
  );
  assert(
    parts.every((p) => p.trim().includes("\n\n")),
    file + ": empty section",
  );
  assert(
    body.includes('<ExampleOutput topic="' + id + '" />'),
    file + ": output",
  );
  assert(
    body.includes('<details className="review">') &&
      body.includes("</summary>"),
    file + ": review",
  );
  if (doc.further)
    assert(
      doc.further[0] && new URL(doc.further[1]).protocol === "https:",
      file,
    );
  for (const m of body.matchAll(/\]\(\/technology\/([a-z0-9-]+)\/\)/g))
    links.push([id, m[1]]);
  assert(parts[5].includes("](/technology/"), file + ": evolution link");
  const snippet = body.split("```ts\n")[1].split("```")[0];
  const js = ts.transpile(snippet, { target: ts.ScriptTarget.ES2023 });
  const printed = [];
  vm.runInNewContext(
    js,
    { console: { log: (x) => printed.push(JSON.stringify(x)) } },
    { timeout: 300, codeGeneration: { strings: false, wasm: false } },
  );
  assert(printed.length, file);
  samples[id] = printed.join("\n");
  const terms = parts
    .join("\n")
    .replace(/```ts[\s\S]*?```/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  records.push({ ...doc, terms: [terms, ...note].join(" ") });
}
for (const [id, key] of links)
  assert(samples[key] && key !== id, id + " -> " + key);
for (const d of records)
  for (const key of d.related) assert(samples[key], d.id + " -> " + key);
assert.equal(Object.keys(plain).length, records.length);
const routes = JSON.parse(fs.readFileSync("src/paths.json", "utf8").trim());
const plan = JSON.parse(fs.readFileSync("src/study-plan.json", "utf8"));
const units = plan.flatMap((g) => g.units);
assert.deepEqual(
  units.map((u) => u.route).sort(),
  routes.map((r) => r.id).sort(),
  "study plan coverage",
);
const lessons = [37, 38, 39, 40].flatMap((n) =>
  JSON.parse(fs.readFileSync("src/lessons/v" + n + ".json", "utf8")),
);
for (const u of units)
  assert(
    u.goal && lessons.some((l) => l.slug === u.lesson),
    u.route + ": missing prep lesson",
  );
const covered = new Set();
assert.equal(new Set(routes.map((r) => r.id)).size, routes.length);
for (const r of routes) {
  assert(
    /^[a-z][a-z0-9-]*$/.test(r.id) &&
      r.title &&
      r.label &&
      r.desc &&
      r.steps.length,
    r.id,
  );
  assert(
    r.question &&
      r.reason &&
      r.options.length >= 2 &&
      Number.isInteger(r.correct) &&
      r.options[r.correct],
    r.id,
  );
  assert(
    r.core?.length && r.core.every((id) => r.steps.some((s) => s[0] === id)),
    r.id + " required topics",
  );
  const ids = new Set();
  for (const [id, why] of r.steps) {
    assert(samples[id] && why && !ids.has(id), r.id + " -> " + id);
    ids.add(id);
    covered.add(id);
  }
}
for (const d of records)
  assert(covered.has(d.id), "Missing learning path for " + d.id);
records.sort((a, b) => a.date.localeCompare(b.date));
fs.writeFileSync(
  "src/records.json",
  JSON.stringify(records.map(({ terms, ...meta }) => meta)),
);
fs.writeFileSync(
  "src/fulltext.json",
  JSON.stringify(Object.fromEntries(records.map((d) => [d.id, d.terms]))),
);
fs.writeFileSync(
  "src/shorts.json",
  JSON.stringify(
    lessons.map(({ slug, title, lead, question }) => ({
      slug,
      title,
      lead,
      question,
    })),
  ),
);
fs.writeFileSync("src/samples.json", JSON.stringify(samples));
const daily = JSON.parse(fs.readFileSync("src/daily.json", "utf8"));
fs.writeFileSync(
  "src/day-titles.json",
  JSON.stringify(daily.days.map((d) => d.title)),
);
console.log(
  records.length + " articles, references and TypeScript examples checked",
);
