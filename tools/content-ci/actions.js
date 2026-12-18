import { $, el, plural } from "./dom.js";
import { ORDER, decisionOf, hooks, pages, readyCount, state } from "./state.js";
import { hideToast, showToast } from "./toast.js";
import { shotState } from "./views/shots.js";
import { planPublish } from "./plan.js";
import { appendPublished, buildDecisions, fetchPublished, saveDecisions } from "./mode.js";
import { outcome, saveErrorText } from "./copy.js";
import { changedPaths, planFor, publishedPaths, restoredPaths, runToEnd, withEntry, workerBase, workerErrorText } from "./publish.js";
import { livePaths, recordFrom } from "./reviews.js";
import { nextUndecided } from "./progress.js";
import { SAMPLE_ID, buildHash } from "./router.js";

export function changed() {
  state.saved = null; // any decision change after saving removes the banner
  state.overrideOpen = false;
  state.overrideError = false;
  state.reason = "";
}

/** Record the route: the page's own URL (so Back works outside da.live) and, in da.live, the shell's URL so a reload or a shared link comes back here. */
export function pushRoute(route) {
  const hash = buildHash(route);
  state.route = route;
  if (location.hash !== hash) history.pushState(null, "", hash);
  try { state.da?.actions?.setHash?.(hash); } catch { /* the shell URL is a convenience */ }
}

export const reviewId = () => state.loadedCs ?? state.bundle.changeSet.id;
export function openReview(cs) {
  const route = { view: "overview", cs };
  pushRoute(route);
  hooks.load(route);
}
export const openSample = () => openReview(SAMPLE_ID);
/** The landing; `retry` reads the list again even though it is already showing. */
export function openLanding() {
  const route = { view: "reviews" };
  pushRoute(route);
  hooks.load(route);
}
export function openProblems() {
  pushRoute({ view: "problems", cs: reviewId() });
  state.focusId = "ov-by-problem";
  hooks.render();
}
export function openProblem(key) {
  pushRoute({ view: "problem", cs: reviewId(), key });
  state.groupOverride = null;
  state.overrideError = false;
  state.reason = "";
  state.focusId = "problem-title";
  hooks.render();
}
export const goOverview = () => { pushRoute({ view: "overview", cs: reviewId() }); hooks.render(); };

/** Choose a page. `fromRoute` is true when the URL already says so (Back, a shared link). */
export function select(path, focusId, fromRoute = false) {
  if (!fromRoute) pushRoute({ view: "page", cs: reviewId(), path });
  state.selected = path;
  state.overrideOpen = false;
  state.overrideError = false;
  state.reason = "";
  state.selChanged = true;
  state.shotWidth = null;
  state.shotFlip = "before";
  state.zoom = null;
  for (const [p, s] of shotState) if (s === "error") shotState.delete(p); // choosing a page again retries
  if (pages().find((p) => p.path === path)?.status === "clean") state.readyOpen = true;
  state.focusId = focusId ?? null;
  hooks.render();
}

export function toggleApproveAll() {
  state.approveAllClean = !state.approveAllClean;
  state.saved = null;
  state.focusId = "approve-all";
  if (state.approveAllClean) {
    showToast(`${plural(readyCount(), "ready page")} approved.`, "Undo", () => {
      state.approveAllClean = false;
      state.saved = null;
      state.focusId = "approve-all";
      hooks.render();
    });
  } else hideToast();
  hooks.render();
}

/** Select the next blocked/warn page without a decision and focus its heading, or point at Save. */
export function advance() {
  const next = ORDER.slice(0, 2).flatMap((s) => pages().filter((p) => p.status === s)).find((p) => !decisionOf(p));
  if (next) {
    select(next.path, "page-title");
    return;
  }
  state.focusId = "finish-review";
  showToast("Every page that needed a decision has one. Finish the review when you're ready.");
  hooks.render();
}

export function decide(page, d) {
  state.decisions[page.path] = d;
  changed();
  advance();
}

export function clearDecision(page) {
  delete state.decisions[page.path];
  changed();
  state.focusId = "page-title";
  hooks.render();
}

export function reviewerOrError() {
  const by = state.reviewer.trim();
  if (!by) {
    state.nameError = true;
    state.focusId = "reviewer";
    hooks.render();
    return null;
  }
  state.nameError = false;
  return by;
}

export function savedRecord(by, extra) {
  const plan = planPublish(state.bundle.report, state.decisions, { approveAllClean: state.approveAllClean });
  return { by, at: new Date(), lines: outcome(plan).saved, ...extra };
}

export function exportDecisions() {
  const by = reviewerOrError();
  if (!by) return;
  const out = buildDecisions(state, by, state.note);
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(out, null, 2)}\n`], { type: "application/json" }));
  const a = el("a", { href: url, download: "decisions.json" });
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  state.saveError = null;
  state.saved = savedRecord(by, { offline: true });
  state.focusId = "save-decisions";
  hooks.render();
}

export async function saveToDa() {
  const by = reviewerOrError();
  if (!by) return;
  state.saving = true;
  state.saved = null;
  state.saveError = null;
  hooks.render();
  try {
    await saveDecisions(state.da, buildDecisions(state, by, state.note));
    state.saved = savedRecord(by, { offline: false, cs: state.da.cs });
  } catch (err) {
    state.saveError = { message: err.message };
  }
  state.saving = false;
  state.focusId = "save-decisions";
  hooks.render();
}

// ---- publish and rollback through the Worker (D37) ----

/** Ask first: publishing and rolling back put pages live or take them off, so they need one more click. */
export function askJob(action) {
  if (state.job?.phase === "running") return;
  state.job = { action, phase: "confirm" };
  state.focusId = "job-go";
  hooks.render();
}

export function cancelJob() {
  state.job = null;
  state.focusId = "job-start";
  hooks.render();
}

const failJob = (job, message, text, status = 0) => { state.job = { ...job, phase: "error", error: { message, text, status } }; };

/** Record what the Worker did in the published record, so the landing, History and a reload show it. A failed write is reported, not fatal. */
async function record(da, kind, paths) {
  const entry = { at: new Date().toISOString(), by: [state.reviewer.trim()].filter(Boolean), paths };
  if (state.da === da) state.published = recordFrom(withEntry(state.published, kind, entry)) ?? state.published;
  try {
    await appendPublished(da, kind, entry);
    return true;
  } catch {
    return false;
  }
}

/** Another call (a second tab, another reviewer) already did the work: reload the record it wrote, so the Finish screen shows it. */
async function refreshPublished(da) {
  const fresh = await fetchPublished(da);
  if (fresh && state.da === da) state.published = fresh;
}

/** Save the decisions (the Worker reads the saved file), then publish in steps until the Worker says it is done. */
export async function publishNow() {
  const by = reviewerOrError();
  const da = state.da;
  if (!by || !da) return;
  const plan = planFor(state);
  const job = { action: "publish", phase: "running", step: "saving", total: plan.publish.length, left: plan.publish.length };
  state.job = job;
  hooks.render();
  try {
    await saveDecisions(da, buildDecisions(state, by, state.note));
  } catch (err) {
    if (state.da !== da) return;
    failJob(job, err.message, saveErrorText(err.message));
    state.focusId = "job-status";
    hooks.render();
    return;
  }
  job.step = "working";
  hooks.render();
  try {
    const result = await runToEnd(da, "publish", { base: workerBase(location.search), onProgress: (r) => { job.left = r.remaining; if (state.da === da) hooks.render(); } });
    // Record only the pages these calls put live (D38): a repeat from a second tab adds no entry. Older Workers don't say, so fall back to the plan.
    const paths = result.newly ?? publishedPaths(plan, result);
    const already = result.newly !== undefined && !paths.length && result.published > 0;
    const recorded = paths.length ? await record(da, "publish", paths) : true;
    if (already) await refreshPublished(da);
    if (state.da !== da) return; // the reviewer moved on; the record above went to this run's review, not the open one
    state.job = { ...job, phase: "done", result, paths, changed: changedPaths(result), recorded, already };
  } catch (err) {
    if (state.da !== da) return;
    failJob(job, err.message, workerErrorText(err, "publish"), err.status);
  }
  state.focusId = "job-status";
  hooks.render();
}

/** Put the pages this run published back to the version saved before the agent ran, and live again. */
export async function rollbackNow() {
  const da = state.da;
  if (!da) return;
  const live = livePaths(state.published);
  const job = { action: "rollback", phase: "running", step: "working", total: live.length, left: live.length };
  state.job = job;
  hooks.render();
  try {
    const result = await runToEnd(da, "rollback", { base: workerBase(location.search), onProgress: (r) => { job.left = r.remaining; if (state.da === da) hooks.render(); } });
    const paths = result.newly ?? restoredPaths(live, result);
    const already = result.newly !== undefined && !paths.length && result.restored > 0;
    const recorded = paths.length ? await record(da, "restore", paths) : true;
    if (already) await refreshPublished(da);
    if (state.da !== da) return;
    state.job = { ...job, phase: "done", result, paths, recorded, already };
  } catch (err) {
    if (state.da !== da) return;
    failJob(job, err.message, workerErrorText(err, "rollback"), err.status);
  }
  state.focusId = "job-status";
  hooks.render();
}

// ---- overview: decide without leaving the list ----

/** Record a decision on the overview and keep the reviewer where they are. */
export function decideHere(page, d, focusId) {
  state.decisions[page.path] = d;
  delete state.picked[page.path];
  changed();
  state.focusId = focusId ?? null;
  hooks.render();
}

export function undoHere(page, focusId) {
  delete state.decisions[page.path];
  changed();
  state.focusId = focusId ?? null;
  hooks.render();
}

export function pick(path, on) {
  if (on) state.picked[path] = true;
  else delete state.picked[path];
  hooks.render();
}

export const clearPicks = () => { state.picked = {}; state.focusId = "find-page"; hooks.render(); };

/** Approve or reject every ticked page. Blocked pages can't be approved here: that needs a reason, on the page itself. */
export function bulk(action) {
  const chosen = pages().filter((p) => state.picked[p.path]);
  const skipped = action === "approve" ? chosen.filter((p) => p.status === "blocked") : [];
  for (const p of chosen) {
    if (skipped.includes(p)) continue;
    state.decisions[p.path] = { action };
    delete state.picked[p.path];
  }
  changed();
  state.picked = Object.fromEntries(skipped.map((p) => [p.path, true]));
  state.focusId = "find-page";
  if (skipped.length) showToast(`${plural(skipped.length, "blocked page")} ${skipped.length === 1 ? "wasn't" : "weren't"} approved. To publish a blocked page anyway, open it and give a reason.`);
  hooks.render();
}

/** "Go through the others one by one": the first blocked or needs-a-look page with no decision, else the first of them. */
export function goThroughOthers() {
  const next = nextUndecided(pages(), state.decisions) ?? pages().find((p) => p.status !== "clean");
  if (next) select(next.path, "page-title");
}

export function goFinish() {
  pushRoute({ view: "finish", cs: reviewId() });
  state.focusId = "finish-title";
  hooks.render();
}

// ---- by problem: decide one problem on several pages ----

const stamp = (key, paths) => { state.groupMade[key] = paths; };

/** Reject every page of the group that has no decision yet. One Undo takes them all back. */
export function rejectGroup(group) {
  const paths = group.items.filter((x) => !state.decisions[x.page.path]).map((x) => x.page.path);
  for (const p of paths) state.decisions[p] = { action: "reject" };
  stamp(group.key, paths);
  changed();
  state.focusId = "undo-group";
  hooks.render();
}

/** Take back what the last group action decided, leaving any page decided since then alone. */
export function undoGroup(group) {
  for (const p of state.groupMade[group.key] ?? []) delete state.decisions[p];
  delete state.groupMade[group.key];
  changed();
  state.focusId = "reject-group";
  hooks.render();
}

/** Publish anyway for blocked pages, with one reason saved on each of them. */
export function overrideGroup(group, paths, reason) {
  for (const p of paths) state.decisions[p] = { action: "approve", override: true, reason };
  if (paths.length > 1 || !state.groupMade[group.key]) stamp(group.key, paths);
  state.groupOverride = null;
  changed();
  state.focusId = "undo-group";
  hooks.render();
}
