import { $ } from "./dom.js";
import { hooks, infoCache, pages, params, state } from "./state.js";
import { hideToast, showToast } from "./toast.js";
import { renderApp, renderFoot, renderTop } from "./views/frame.js";
import { resetShots } from "./views/shots.js";
import { recordFrom } from "./reviews.js";
import { detectDaMode, fetchBundle, fetchCanWrite, fetchDecisions, fetchPublished, listReviews, loadSummaries, reviewerFromSdk } from "./mode.js";
import { decide, select } from "./actions.js";
import { keyAction } from "./keys.js";
import { SAMPLE_ID, neighbours, pageOrder, routeFromLocation } from "./router.js";
import { refreshLanding } from "./views/reviews.js";
import { summary } from "./copy.js";

// da.live pins color-scheme: light (nexter.css, nx2 styles.css), so inside da.live the panel is light too. Opened on its own it
// follows the system setting. ?theme=light|dark|auto overrides either (D26).
const theme = new URLSearchParams(location.search).get("theme");
const inShell = window.parent !== window;
document.documentElement.style.colorScheme = theme === "dark" ? "dark" : theme === "light" ? "light" : theme === "auto" || !inShell ? "light dark" : "light";

function render() {
  const active = document.activeElement;
  const focusId = state.focusId ?? (active && active !== document.body ? active.id : "");
  state.focusId = null;
  const list = document.querySelector(".list");
  const detail = document.querySelector(".detail");
  const keep = { list: list?.scrollTop ?? 0, detail: detail?.scrollTop ?? 0, page: window.scrollY };
  renderTop();
  renderApp();
  renderFoot();
  const list2 = document.querySelector(".list");
  const detail2 = document.querySelector(".detail");
  if (list2) list2.scrollTop = keep.list;
  if (detail2) detail2.scrollTop = state.selChanged ? 0 : keep.detail;
  if (!list2) window.scrollTo(0, keep.page);
  if (state.selChanged) {
    document.querySelector('.row[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
    state.selChanged = false;
  }
  if (focusId) {
    const target = $(focusId);
    if (target && !target.disabled) target.focus();
  }
  if (state.reveal) {
    $("shots")?.scrollIntoView({ block: "nearest" });
    state.reveal = false;
  }
}

hooks.render = render;

// ---- load ----

const explicitHash = () => location.hash.startsWith("#/");

/** The landing: list the site's reviews, then read the newest few so each row can say where it stands. */
async function loadLanding(sdk) {
  const r = state.reviews;
  r.items = [];
  r.error = null;
  if (!sdk) {
    r.status = "offline";
  } else {
    r.status = "loading";
    state.view = "reviews";
    render();
    try {
      r.items = await listReviews(sdk);
      r.status = "ready";
    } catch (err) {
      r.status = "error";
      r.error = err.message;
    }
  }
  state.view = "reviews";
  render();
  if (r.status !== "ready") return;
  const mine = r.items;
  await loadSummaries(sdk, mine, { onItem: () => { if (state.view === "reviews" && state.reviews.items === mine) refreshLanding(); } });
}

async function load(route = routeFromLocation(location)) {
  state.view = "loading";
  state.bundle = null;
  state.published = null;
  state.da = null;
  state.loadError = null;
  state.decisions = {};
  state.approveAllClean = false;
  state.saved = null;
  state.saveError = null;
  state.job = null;
  infoCache.clear();
  resetShots();
  state.shotWidth = null;
  state.zoom = null;
  state.route = route;
  hideToast();
  render();
  if (!state.sdkTried) {
    state.sdkTried = true;
    state.sdk = await detectDaMode({ search: route.cs && route.cs !== SAMPLE_ID ? `?cs=${route.cs}` : "", embedded: window.parent !== window });
    state.canList = Boolean(state.sdk) || explicitHash();
  }
  if (route.view === "reviews" && (state.sdk || explicitHash())) return loadLanding(state.sdk);
  const da = state.sdk && route.cs && route.cs !== SAMPLE_ID ? { ...state.sdk, cs: route.cs } : null;
  if (route.view === "reviews") state.route = { view: "overview", cs: route.cs ?? "" };
  state.canWrite = null;
  state.loadedCs = route.cs ?? null;
  let note = "";
  let src = params.get("src") ?? "./sample/review.json";
  try {
    if (da) {
      state.da = da;
      const who = reviewerFromSdk(da);
      if (who) { state.reviewer = who; da.identified = true; }
      state.bundle = await fetchBundle(da);
      state.canWrite = await fetchCanWrite(da);
      state.published = await fetchPublished(da);
      src = `/.content-ci/reviews/${da.cs}.json`;
      // Reopening a saved review shows its decisions, so saving again does not silently drop them.
      try {
        const prev = await fetchDecisions(da);
        if (prev) {
          state.decisions = prev.decisions;
          state.approveAllClean = prev.approveAllClean;
          note = "Your saved decisions are back. Change any of them and save again.";
        }
      } catch {
        note = "Your earlier decisions couldn't be loaded. Decisions you save now replace them.";
      }
    } else {
      if (params.get("state") === "error") throw new Error("HTTP 404 reading /.content-ci/reviews/cs-example.json");
      const res = await fetch(src);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.bundle = await res.json();
      if (params.has("published")) state.published = recordFrom(await fetch("./sample/published.json").then((r) => r.json()).catch(() => null)); // preview of a published review
      if (params.get("state") === "empty") {
        state.bundle.report = { ...state.bundle.report, pages: [], summary: { pages: 0, clean: 0, warn: 0, blocked: 0 } };
      }
      state.loadedCs ??= state.bundle.changeSet?.id ?? null;
    }
    const all = pages();
    if (!all.length) state.view = "empty";
    else {
      state.view = "review";
      const first = (route.view === "page" && all.find((p) => p.path === route.path)) || pageOrder(all)[0] || all[0];
      state.selected = first.path;
      state.readyOpen = first.status === "clean";
    }
  } catch (err) {
    state.bundle = null;
    state.view = "error";
    state.loadError = { message: err.message, src };
  }
  render();
  if (note && state.view === "review") showToast(note);
}

hooks.load = load;

/** Back, Forward and edited URLs: show what the hash names. */
function onRoute() {
  if (!state.canList || state.view === "loading") return;
  const route = routeFromLocation({ hash: location.hash });
  if (route.view === "reviews") {
    if (state.view !== "reviews") load(route);
    return;
  }
  if (state.view === "reviews" || state.view === "error" || route.cs !== state.loadedCs) {
    load(route);
    return;
  }
  state.route = route;
  if (route.view === "page" && route.path !== state.selected && pages().some((p) => p.path === route.path)) select(route.path, null, true);
  else render();
}
/** J / K / A / R on a page screen. */
document.addEventListener("keydown", (e) => {
  if (state.view !== "review" || state.route.view !== "page") return;
  const action = keyAction(e);
  if (!action) return;
  const page = pages().find((x) => x.path === state.selected);
  if (!page) return;
  e.preventDefault();
  if (action === "next" || action === "prev") {
    const n = neighbours(pages(), page.path)[action];
    if (n) select(n.path, "page-title");
  } else if (action === "reject") decide(page, { action: "reject" });
  else if (page.status === "blocked") showToast("A blocked page needs a reason to publish. Choose Publish anyway on the page, or reject it.");
  else decide(page, { action: "approve" });
});
window.addEventListener("popstate", onRoute);
window.addEventListener("hashchange", onRoute);

load();
