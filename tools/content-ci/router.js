// Hash routes for the review panel. DOM-free so it can be unit tested (see src/router.test.ts).
//   #/                          reviews (landing)
//   #/r/<cs>                    review overview
//   #/r/<cs>/p/<page path>      one page; optional ?tab=summary|text|looks|tech|history
//   #/r/<cs>/finish             finish
//   #/r/<cs>/problems           by problem: the list of problems
//   #/r/<cs>/problems/<key>     one problem across its pages (key like claims:price)
// A plain ?cs=<cs> link (the old form) opens that review's overview.

export const ORDER = ["blocked", "warn", "clean"];
export const TABS = ["summary", "text", "looks", "tech", "history"];
const CS_RE = /^(?!\.+$)[A-Za-z0-9._-]+$/; // a plain file name: no slashes, and not "." or ".."
export const isReviewId = (s) => typeof s === "string" && CS_RE.test(s);
/** Reserved review id: the bundled sample, opened from the landing. It is never read from DA and never saved there. */
export const SAMPLE_ID = "sample";

const KEY_RE = /^[a-z]+:[A-Za-z0-9._-]+$/; // an issue key, see issueKey in copy.js
const seg = (s) => encodeURIComponent(s);
const unseg = (s) => { try { return decodeURIComponent(s); } catch { return null; } };

/** @returns {{view: "reviews"} | {view: "overview" | "finish" | "problems", cs: string} | {view: "problem", cs: string, key: string} | {view: "page", cs: string, path: string, tab?: string}} */
export function parseHash(hash) {
  const [route, query = ""] = String(hash ?? "").replace(/^#/, "").split("?");
  const parts = route.split("/").filter(Boolean);
  if (parts[0] !== "r" || !parts[1]) return { view: "reviews" };
  const cs = unseg(parts[1]);
  if (!cs || !CS_RE.test(cs)) return { view: "reviews" };
  if (parts[2] === "finish") return { view: "finish", cs };
  if (parts[2] === "problems") {
    const key = parts[3] ? unseg(parts[3]) : null;
    return key && KEY_RE.test(key) ? { view: "problem", cs, key } : { view: "problems", cs };
  }
  if (parts[2] === "p" && parts.length > 3) {
    const segs = parts.slice(3).map(unseg);
    if (segs.some((s) => s == null || s === "." || s === "..")) return { view: "overview", cs };
    const tab = new URLSearchParams(query).get("tab");
    return { view: "page", cs, path: `/${segs.join("/")}`, ...(TABS.includes(tab) ? { tab } : {}) };
  }
  return { view: "overview", cs };
}

export function buildHash(route) {
  if (!route || route.view === "reviews") return "#/";
  const base = `#/r/${seg(route.cs)}`;
  if (route.view === "finish") return `${base}/finish`;
  if (route.view === "problems") return `${base}/problems`;
  if (route.view === "problem") return `${base}/problems/${seg(route.key)}`;
  if (route.view === "page") {
    const path = route.path.split("/").filter(Boolean).map(seg).join("/");
    return `${base}/p/${path}${route.tab && route.tab !== "summary" ? `?tab=${route.tab}` : ""}`;
  }
  return base;
}

/** The route for the page's URL: the hash if it names a review, else an old ?cs= link, else the landing. */
export function routeFromLocation({ search = "", hash = "" } = {}) {
  const fromHash = parseHash(hash);
  if (fromHash.view !== "reviews") return fromHash;
  const cs = new URLSearchParams(search).get("cs");
  return cs && CS_RE.test(cs) ? { view: "overview", cs } : { view: "reviews" };
}

/** Pages in review order: blocked, then needs a look, then ready; the bundle's order within each group. */
export const pageOrder = (pages) => ORDER.flatMap((s) => pages.filter((p) => p.status === s));

/** @returns {{index: number, total: number, prev: object | null, next: object | null}} (index is 0-based, -1 if the path is unknown) */
export function neighbours(pages, path) {
  const list = pageOrder(pages);
  const index = list.findIndex((p) => p.path === path);
  return { index, total: list.length, prev: index > 0 ? list[index - 1] : null, next: index >= 0 && index < list.length - 1 ? list[index + 1] : null };
}
