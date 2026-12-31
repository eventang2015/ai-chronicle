export const length = 56;
export const dayNumbers = Array.from({ length }, (_, i) => i + 1);
export function dayNumber(s: string) {
  const n = Number(s);
  return Number.isInteger(n) && n >= 1 && n <= length && String(n) === s
    ? n
    : 0;
}
export function localDate(now = new Date()) {
  return [
    String(now.getFullYear()),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}
export function validDate(value: string) {
  if (value === "imported") return true;
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const date = new Date(value);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}
export function schedule(read: (key: string) => string, today = localDate()) {
  const dates = dayNumbers.map((n) => read("day-" + n));
  const done = dayNumbers.filter((n) => validDate(dates[n - 1]));
  const next = dayNumbers.find((n) => !done.includes(n)) || 0;
  const last = dayNumber(read("plan-current"));
  const active = last && !done.includes(last) ? last : next;
  return {
    done,
    dates,
    next,
    active,
    today: done.filter((n) => dates[n - 1] === today),
  };
}
export function addPlanFields(entries: Map<string, (s: string) => boolean>) {
  for (const n of dayNumbers) {
    entries.set("day-" + n, validDate);
    entries.set("journal-" + n, (s) => s.length <= 400);
  }
  entries.set("plan-current", (s) => !!dayNumber(s));
  for (let i = 1; i <= 20; i++)
    for (const run of [1, 2])
      entries.set("case-" + run + "-" + i, (s) => s === "yes" || s === "no");
}
