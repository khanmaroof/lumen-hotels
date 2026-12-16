// The landing's data: which reviews a site has and where each one stands. DOM-free so it can be unit tested (see src/reviews.test.ts).
import { isReviewId } from "./router.js";

export const FILTERS = ["waiting", "saved", "all"];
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

/**
 * Where a review stands, from its digest and its saved decisions.json (null when none was saved):
 * waiting (nothing decided), partial (some pages decided) or saved (every page decided).
 * A ready page counts as decided when "approve all ready" was saved.
 * @returns {{kind: "waiting"} | {kind: "partial", decided: number, total: number} | {kind: "saved", by: string}}
 */
export function standing(d, file) {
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
    return filter === "saved" ? kind === "saved" : kind !== "saved";
  });
}

export const countByFilter = (items) => ({ waiting: filterReviews(items, "waiting").length, saved: filterReviews(items, "saved").length, all: items.length });

/** Run `fn` over `items`, at most `size` at a time. */
export async function pool(items, size, fn) {
  let next = 0;
  const worker = async () => { while (next < items.length) await fn(items[next++]); };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
}
