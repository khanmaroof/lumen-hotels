// The landing's data: which reviews a site has and where each one stands. DOM-free so it can be unit tested (see src/reviews.test.ts).
import { isReviewId } from "./router.js";

export const FILTERS = ["waiting", "saved", "published", "all"];
export const LOOKUP_LIMIT = 10; // bundles read for the landing: the newest few, so it opens quickly
export const LOOKUP_PARALLEL = 3;

/** admin.da.live/list entries -> [{cs, lastModified}], newest first. Keeps the review files and skips the screenshot folders beside them. */
export function listFromDa(entries) {
  if (!Array.isArray(entries)) return [];
  return entries
    .filter((e) => e?.ext === "json" && isReviewId(e.name))
    .map((e) => ({ cs: e.name, lastModified: Number(e.lastModified) || 0 }))
    .sort((a, b) => b.lastModified - a.lastModified || a.cs.localeCompare(b.cs));
}

/** What the landing shows of a bundle. Small, so ten of them stay cheap to keep. */
export function digest(bundle) {
  const run = bundle?.changeSet?.run ?? {};
  const pages = bundle?.report?.pages ?? [];
  const count = (s) => pages.filter((p) => p.status === s).length;
  return {
    task: String(run.task ?? ""),
    agent: String(run.agent?.name ?? run.agent?.id ?? ""),
    startedAt: run.startedAt ?? null,
    total: pages.length,
    clean: count("clean"),
    warn: count("warn"),
    blocked: count("blocked"),
    paths: pages.map((p) => ({ path: p.path, status: p.status })),
  };
}

const isoOk = (t) => typeof t === "string" && !Number.isNaN(Date.parse(t));
const strings = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === "string" && x) : []);

/**
 * /.content-ci/published/<cs>.json (written by `content-ci publish` and `rollback`, D27) -> a clean record, or null when
 * there is none or it holds nothing usable. Entries come out oldest first. Unknown fields are ignored.
 * @returns {null | {publishes: {at: string, by: string[], paths: string[]}[], restores: {at: string, paths: string[], live: boolean}[]}}
 */
export function recordFrom(file) {
  if (!file || typeof file !== "object") return null;
  const byTime = (a, b) => Date.parse(a.at) - Date.parse(b.at);
  const publishes = (Array.isArray(file.publishes) ? file.publishes : []).filter((e) => isoOk(e?.at)).map((e) => ({ at: e.at, by: strings(e.by), paths: strings(e.paths) })).sort(byTime);
  const restores = (Array.isArray(file.restores) ? file.restores : []).filter((e) => isoOk(e?.at)).map((e) => ({ at: e.at, paths: strings(e.paths), live: e.live === true })).sort(byTime);
  return publishes.length || restores.length ? { publishes, restores } : null;
}

/**
 * The pages this record says are live from this review, in time order: a publish adds its pages, a restore that was
 * published again takes them off. A restore that was only previewed leaves the published page live, so it changes nothing here.
 */
export function livePaths(record) {
  const events = [...(record?.publishes ?? []).map((e) => ({ ...e, kind: "publish" })), ...(record?.restores ?? []).map((e) => ({ ...e, kind: "restore" }))]
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.kind === "publish" ? -1 : 1));
  const live = new Set();
  for (const e of events) for (const p of e.paths) { if (e.kind === "publish") live.add(p); else if (e.live) live.delete(p); }
  return [...live];
}

/** What happened to one page, oldest first: [{kind: "published", at, by}, {kind: "restored", at, live}]. */
export function pageEvents(record, path) {
  const out = [
    ...(record?.publishes ?? []).filter((e) => e.paths.includes(path)).map((e) => ({ kind: "published", at: e.at, by: e.by })),
    ...(record?.restores ?? []).filter((e) => e.paths.includes(path)).map((e) => ({ kind: "restored", at: e.at, live: e.live })),
  ];
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.kind === "published" ? -1 : 1));
}

/**
 * Where a review stands, from its digest, its saved decisions.json (null when none was saved) and its published record
 * (null when none): published (a publish is on record; `live` pages are still live from it, 0 after a full restore),
 * waiting (nothing decided), partial (some pages decided) or saved (every page decided).
 * A ready page counts as decided when "approve all ready" was saved.
 * @returns {{kind: "waiting"} | {kind: "partial", decided: number, total: number} | {kind: "saved", by: string} | {kind: "published", at: string, count: number, live: number, by: string}}
 */
export function standing(d, file, record = null) {
  if (record?.publishes.length) {
    const first = record.publishes[0];
    const count = new Set(record.publishes.flatMap((e) => e.paths)).size;
    return { kind: "published", at: record.publishes.at(-1).at, count, live: livePaths(record).length, by: first.by[0] ?? "" };
  }
  const decisions = file?.decisions ?? {};
  const decided = d.paths.filter((p) => ["approve", "reject"].includes(decisions[p.path]?.action) || (p.status === "clean" && file?.approveAllClean === true)).length;
  if (!d.total || !decided) return { kind: "waiting" };
  if (decided < d.total) return { kind: "partial", decided, total: d.total };
  const by = Object.values(decisions).map((x) => x?.by).find((b) => typeof b === "string" && b) ?? "";
  return { kind: "saved", by };
}

/** @param {{cs: string, standing?: {kind: string}, error?: string}[]} items */
export function filterReviews(items, filter, query = "") {
  const q = String(query).trim().toLowerCase();
  return items.filter((it) => {
    if (q && !`${it.digest?.task ?? ""} ${it.digest?.agent ?? ""} ${it.cs}`.toLowerCase().includes(q)) return false;
    if (filter === "all") return true;
    if (it.error) return false;
    const kind = it.standing?.kind; // not read yet: shown under Waiting, so nothing hides
    if (filter === "published") return kind === "published";
    if (kind === "published") return false; // published reviews leave Waiting and Saved
    return filter === "saved" ? kind === "saved" : kind !== "saved";
  });
}

export const countByFilter = (items) => ({ waiting: filterReviews(items, "waiting").length, saved: filterReviews(items, "saved").length, published: filterReviews(items, "published").length, all: items.length });

/** Run `fn` over `items`, at most `size` at a time. */
export async function pool(items, size, fn) {
  let next = 0;
  const worker = async () => { while (next < items.length) await fn(items[next++]); };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
}
