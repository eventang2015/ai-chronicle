import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  dayNumber,
  dayNumbers,
  validDate,
  localDate,
  schedule,
  addPlanFields,
} from "../src/day-progress.ts";
const json = (f) => JSON.parse(readFileSync("src/" + f + ".json", "utf8"));
const { days, weeks, cases } = json("daily");
test("56 天计划覆盖 46 课、六个原理实验和三组结课题", () => {
  assert.deepEqual(
    days.map((t) => t.day),
    dayNumbers,
  );
  assert.equal(weeks.length, 8);
  const links = days.flatMap((d) => d.links);
  for (const d of days)
    assert(d.links.length && d.task && d.extra && d.check && d.title);
  for (const t of json("shorts"))
    assert(links.includes("/course/" + t.slug + "/"));
  assert.equal(
    new Set(links.filter((p) => p.startsWith("/principles/"))).size,
    6,
  );
  assert.equal(cases.length, 20);
  assert.deepEqual(
    ["普通", "资料不足", "越权"].map(
      (group) => cases.filter((c) => c.group === group).length,
    ),
    [10, 5, 5],
  );
  const csv = readFileSync("public/plan-cases.csv", "utf8");
  for (const c of cases)
    assert(csv.includes(c.question) && csv.includes(c.answer));
});
test("跳读、漏学、同日多次、完成和撤销互不混淆", () => {
  const date = "2026-12-31",
    store = { "course-families": "done", "day-5": "imported" };
  const current = () => schedule((k) => store[k] || "", date);
  assert.equal(current().next, 1);
  store["plan-current"] = "3";
  assert.equal(current().active, 3);
  store["day-3"] = date;
  assert.equal(current().active, 1);
  store["day-1"] = date;
  assert.equal(current().active, 2);
  assert.deepEqual(current().today, [1, 3]);
  for (const n of dayNumbers) store["day-" + n] = date;
  assert.equal(current().active, 0);
  store["day-29"] = "";
  assert.equal(current().active, 29);
  assert.equal(current().done.length, 55);
});
test("本地日期、旧版迁移与备份字段校验", () => {
  assert.equal(localDate(new Date(2026, 11, 31, 0, 1)), "2026-12-31");
  for (const s of ["0", "57", "-1", "3.5", "1e1", ""])
    assert.equal(dayNumber(s), 0);
  assert.equal(dayNumber("56"), 56);
  assert(!validDate("2026-02-29"));
  assert(validDate("2028-02-29"));
  const entries = new Map();
  addPlanFields(entries);
  assert(entries.get("day-56")("imported"));
  assert(!entries.has("day-57"));
  assert(!entries.get("journal-1")("a".repeat(401)));
  assert(entries.get("case-2-20")("no"));
  assert(!entries.get("case-1-1")("other"));
});
