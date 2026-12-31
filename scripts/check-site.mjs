import fs from "node:fs";
import assert from "node:assert/strict";
const origin = "https://ai-chronicle-3tl.pages.dev";
const html = new Map(),
  anchors = new Map();
const read = (f) => fs.readFileSync(f, "utf8");
for (const f of fs.readdirSync("dist", { recursive: true }).sort()) {
  if (!f.endsWith("index.html")) continue;
  const path = "/" + f.replaceAll("\\", "/").slice(0, -10);
  const body = read("dist/" + f);
  assert(
    body.includes('rel="canonical" href="' + origin + path + '"') &&
      body.includes('property="og:title"'),
    path,
  );
  html.set(path, body);
  anchors.set(
    path,
    new Set([...body.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])),
  );
}
const labs = JSON.parse(read("src/labs.json"));
const ids = JSON.parse(read("src/records.json")).map((t) => t.id);
const routes = JSON.parse(read("src/paths.json")).map((t) => t.id);
function check(raw, from) {
  const { pathname, hash } = new URL(raw, origin + from);
  if (pathname.endsWith(".csv")) {
    assert(
      fs.statSync("dist" + pathname).isFile() &&
        read("dist" + pathname) === read("public" + pathname),
      from + " => " + raw,
    );
    return;
  }
  assert(html.has(pathname), from + " => " + raw);
  if (!hash) return;
  if (pathname === "/plan/" && /^#d([1-9]|[1-4][0-9]|5[0-6])$/.test(hash))
    return;
  const id = decodeURIComponent(hash.slice(1));
  if (["/", "/graph/"].includes(pathname) && ids.includes(id)) return;
  if (pathname === "/paths/" && routes.includes(id)) return;
  if (
    pathname === "/lab/" &&
    ["batch", "prefill", "draft", "routing"].includes(id)
  )
    return;
  assert(anchors.get(pathname).has(id), from + " => " + raw);
}
for (const [path, body] of html)
  for (const [, link] of body.matchAll(/<a\s[^>]*?href="([/#][^"]*)"/g))
    check(link, path);
for (const lab of labs) check(lab.href, "/");
for (const task of JSON.parse(read("src/daily.json")).days)
  for (const link of task.links) check(link, "/plan/");
const pages = [...html.keys()].filter((p) => p !== "/me/");
fs.writeFileSync(
  "dist/sitemap.xml",
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    pages.map((p) => "<url><loc>" + origin + p + "</loc></url>").join("\n") +
    "\n</urlset>\n",
);
fs.writeFileSync(
  "dist/robots.txt",
  "User-agent: *\nAllow: /\nSitemap: " + origin + "/sitemap.xml\n",
);
console.log(html.size + " pages checked, " + pages.length + " sitemap URLs");
