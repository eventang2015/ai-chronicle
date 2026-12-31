import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
const notes = JSON.parse(readFileSync("src/plain.json", "utf8"));
let quizzes = 0;
for (const [id, lines] of Object.entries(notes)) {
  const html = readFileSync("dist/technology/" + id + "/index.html", "utf8");
  const start = html.indexOf('data-topic="' + id + '"');
  assert(start > 0 && start < html.indexOf('id="底层原理"'), id);
  const region = html.slice(start, html.indexOf("</section>", start));
  for (const line of lines)
    assert(
      region.includes(
        line
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;"),
      ),
      id + " text missing",
    );
  if (lines.length === 4) {
    assert(region.includes('class="plain-check"'), id);
    quizzes++;
  }
  const prep = html.match(/href="(\/course\/[\w-]+\/)">补基础/);
  assert(prep && existsSync("dist" + prep[1] + "index.html"), id + " lesson");
}
console.log(
  Object.keys(notes).length +
    " published ELI5 sections checked, " +
    quizzes +
    " review questions",
);
