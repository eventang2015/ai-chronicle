import { read, save } from "./data";
export function internal(v: string) {
  return /^\/(?:course|technology|paths|principles)\/[a-z0-9-]*\/?(?:\?(?:path=[a-z0-9-]+|main=1))?(?:#[a-zA-Z0-9_%-]+)?$/.test(
    v,
  )
    ? v
    : "";
}
export const resume = (key = "last") => internal(read(key));
export function remember(key: string, href: string) {
  if (!internal(href)) return;
  save(key, href);
  save("last", href);
}
// Only store headings. A resumed link still works after text edits or on a narrower screen.
export function follow(
  key: string,
  base: string,
  finished: () => boolean,
  next: string,
) {
  const headings = Array.from(
    document.querySelectorAll<HTMLElement>("article h2[id]"),
  );
  let last = "",
    pending = 0;
  function record() {
    pending = 0;
    const anchor = headings
      .filter((h) => h.getBoundingClientRect().top < 135)
      .at(-1);
    const target = finished()
      ? next
      : base + (anchor ? "#" + encodeURIComponent(anchor.id) : "");
    if (last !== target) remember(key, (last = target));
  }
  const scroll = () => {
    if (!pending) pending = requestAnimationFrame(record);
  };
  record();
  window.addEventListener("scroll", scroll, { passive: true });
  window.addEventListener("pageshow", record);
  return () => {
    cancelAnimationFrame(pending);
    window.removeEventListener("scroll", scroll);
    window.removeEventListener("pageshow", record);
  };
}
