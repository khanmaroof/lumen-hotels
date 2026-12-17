// How far a review has got, and what the overview shows. DOM-free so it can be unit tested (see src/progress.test.ts).
import { ORDER } from "./router.js";

const decidedBy = (page, decisions, approveAllClean) =>
  ["approve", "reject"].includes(decisions[page.path]?.action) || (page.status === "clean" && approveAllClean === true);

/** Pages with a decision of their own, plus ready pages covered by "approve all ready". */
export const decidedCount = (pages, decisions, approveAllClean) => pages.filter((p) => decidedBy(p, decisions, approveAllClean)).length;

/** @returns {{blocked: object[], warn: object[], clean: object[]}} */
export function groupPages(pages) {
  return Object.fromEntries(ORDER.map((s) => [s, pages.filter((p) => p.status === s)]));
}

/** The first blocked or needs-a-look page with no decision yet, else null. Ready pages are not "the others". */
export function nextUndecided(pages, decisions) {
  return ORDER.slice(0, 2).flatMap((s) => pages.filter((p) => p.status === s)).find((p) => !decisions[p.path]) ?? null;
}

/** "7 pages changed something they shouldn't. 21 are ready to publish." */
export function verdictLine({ pages, clean, warn, blocked }) {
  const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  if (!pages) return "The agent did not change any pages.";
  if (clean === pages) return pages === 1 ? "The 1 changed page is ready to publish." : `All ${pages} changed pages are ready to publish.`;
  const ready = clean ? ` ${clean === 1 ? "1 is" : `${clean} are`} ready to publish.` : " None are ready to publish yet.";
  if (blocked) return `${pl(blocked, "page changed something it shouldn't", "pages changed something they shouldn't")}.${ready}`;
  return `${pl(warn, "page needs a look", "pages need a look")}.${ready}`;
}

/** What the run was allowed to change: nothing but wording when its list is empty. */
export const mayChangeText = (allowed) => (allowed?.length ? allowed.join(", ") : "Wording only");

/** "Protected" in About this request (D28): the rule names the bundle lists, as words. Empty when it lists none. */
export const protectedText = (rules) => (Array.isArray(rules) ? rules.filter((r) => typeof r === "string" && r) : []).map((r) => { const w = r.replace(/[-_]+/g, " ").trim(); return w.charAt(0).toUpperCase() + w.slice(1); }).join(", ");

/** "Restore point" in About this request (D28), from `run.restorePoint` and the run's page count. Empty when the bundle does not say. */
export function restorePointText(restorePoint, total) {
  const saved = restorePoint?.saved;
  if (!Number.isInteger(saved) || saved < 1) return "";
  const n = Number.isInteger(total) && total > 0 ? total : saved;
  if (saved >= n) return `Saved for ${n === 1 ? "the page" : `all ${n} pages`} before the agent ran`;
  return `Saved for ${saved} of ${n} pages before the agent ran`;
}

/** Rows matching a "find a page" box: by title, path or why it was flagged. `text` maps a page to its searchable words. */
export const matchPages = (pages, query, text) => {
  const q = String(query ?? "").trim().toLowerCase();
  return q ? pages.filter((p) => text(p).toLowerCase().includes(q)) : pages;
};
