import { pageName, pageIssues, pageReason } from "./copy.js";

export { ORDER } from "./router.js";
export const PILL = { blocked: "red", warn: "orange", clean: "green" };
export const params = new URLSearchParams(location.search);

export const state = {
  view: "loading", // loading | error | empty | review | reviews (the landing)
  route: { view: "reviews" }, // see router.js
  canWrite: null, // false when DA says this user can only read; null when unknown
  note: "", // finish: the optional note saved with the decisions
  picked: {}, // overview: path -> true for the pages ticked for a bulk action
  ovQuery: "", // overview: "find a page"
  groupMade: {}, // by problem: issue key -> paths the last group action decided, so the group can be undone as one
  groupOverride: null, // by problem: "all" or a page path while the Publish anyway reason form is open
  ovMore: { blocked: false, warn: false, clean: false }, // overview: group expanded past its first few rows
  sdk: null, // the da.live SDK data ({org, repo, token, context, actions}) once resolved; null offline
  sdkTried: false,
  canList: false, // the landing exists (da.live, or opened at #/): "All reviews" links show
  loadedCs: null, // the review id the open review was loaded for (the route's, or the bundle's offline)
  reviews: { status: "idle", items: [], error: null, filter: "waiting", query: "" }, // the landing: idle | loading | ready | error | offline
  bundle: null,
  published: null, // the published record (D27) of the open review, as `recordFrom` reads it; null when there is none
  job: null, // publish or rollback through the Worker: {action, phase: confirm | running | done | error, ...} (publish.js, views/publish.js)
  decisions: {}, // path -> {action, override?, reason?}
  approveAllClean: false,
  selected: null,
  reviewer: "",
  da: null, // {cs, org, repo, token, context} when running as a da.live app
  saving: false,
  saved: null, // {by, at, lines, offline, cs?} after a successful save or download
  saveError: null, // {message}
  nameError: false,
  loadError: null, // {message, src}
  readyOpen: false,
  overrideOpen: false,
  overrideError: false,
  reason: "",
  expanded: {}, // path -> text changes shown
  detailsOpen: false,
  focusId: null,
  selChanged: false,
  shotWidth: null, // 390 | 1280 for the selected page; null opens at the default
  shotView: "side", // side | swipe | flip
  shotFlip: "before", // which picture Flip shows
  shotSwipe: 50, // percent of the picture that shows Before in Swipe
  zoom: null, // {path, n}: zoomed to problem n of that page
  reveal: false, // scroll the screenshots into view after the next render
};

// ---- data helpers ----

export const pages = () => state.bundle.report.pages;
export const run = () => state.bundle.changeSet.run;
export const decisionOf = (page) => state.decisions[page.path];
export const readyCount = () => pages().filter((p) => p.status === "clean" && decisionOf(p)?.action !== "reject").length;

export const infoCache = new Map();
export function info(page) {
  let i = infoCache.get(page.path);
  if (!i) {
    const text = state.bundle.pageText?.[page.path];
    const ctx = { task: run().task, text };
    const { issues, notes } = pageIssues(page, ctx);
    i = { issues, notes, text, name: pageName(page.path, text?.title), reason: pageReason(page, ctx) };
    infoCache.set(page.path, i);
  }
  return i;
}

export const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
export function formatDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso ?? "") : dateFmt.format(d);
}

/** Set by panel.js: lets modules ask for a re-render without importing it (avoids an import cycle). */
export const hooks = { render: () => {}, load: (_route) => {} };
