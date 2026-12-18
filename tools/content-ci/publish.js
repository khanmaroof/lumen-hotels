// Publish and rollback through the Content CI Worker (content-ci-mcp D30; D37). DOM-free so it can be unit tested (see src/publish.test.ts).
// The Worker does the work (preview, live, restore) as technical accounts; the panel only sends the reviewer's own da.live
// token and repeats the call until the Worker says it is done (each call handles up to 8 pages).

import { planPublish } from "./plan.js";

/** Dev deployment of the Worker. `?worker=<url>` may only point at it or at localhost (for `wrangler dev`): the reviewer's token goes to that host. */
export const DEFAULT_WORKER_URL = "https://content-ci-mcp-dev.mo-khan-f19.workers.dev";
export const MAX_CALLS = 40; // 8 pages a call: well past any run, and a stop for a Worker that never reports done

/** The Worker's base URL: `?worker=` when it is the default Worker or localhost, else the default. No trailing slash. */
export function workerBase(search = "") {
  const raw = new URLSearchParams(search).get("worker");
  if (raw) {
    try {
      const u = new URL(raw);
      const local = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
      if (local && (u.protocol === "https:" || u.protocol === "http:")) return u.origin;
      if (u.origin === new URL(DEFAULT_WORKER_URL).origin) return u.origin;
    } catch { /* not a URL: use the default */ }
  }
  return DEFAULT_WORKER_URL;
}

/** The Worker names a run `run-…`; the review's change set is `cs-run-…`. Null for anything else. */
export const runIdFromCs = (cs) => (/^cs-(run-[a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(String(cs ?? "")) ?? [])[1] ?? null;

export class WorkerError extends Error {
  /** @param {string} message @param {number} status 0 = the call never got an answer */
  constructor(message, status = 0) {
    super(message);
    this.status = status;
  }
}

/** One call to /api/runs/<runId>/<action>. Throws WorkerError. The token is only sent as the Authorization header. */
export async function callWorker(da, action, { base = workerBase(), fetchFn = fetch } = {}) {
  const runId = runIdFromCs(da.cs);
  if (!runId) throw new WorkerError("not an agent run", 400);
  let res;
  try {
    res = await fetchFn(`${base}/api/runs/${runId}/${action}`, { method: "POST", headers: { Authorization: `Bearer ${da.token}` } });
  } catch (err) {
    throw new WorkerError(err?.message ?? "network error", 0);
  }
  let body = null;
  try { body = await res.json(); } catch { /* an error page, not JSON */ }
  if (!res.ok) throw new WorkerError(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`, res.status);
  if (!body || typeof body.done !== "boolean") throw new WorkerError("unexpected answer from the server", res.status);
  return body;
}

/**
 * Call until `done`. `onProgress(result)` runs after each call. Stops with a WorkerError when a call makes no progress
 * (`remaining` did not shrink), so a stuck run cannot loop for ever. Returns the last result, with `newly`:
 * the pages these calls handled themselves, when the Worker reports them (D38).
 */
export async function runToEnd(da, action, { onProgress = () => {}, maxCalls = MAX_CALLS, ...opts } = {}) {
  let last = null;
  let newly; // the pages these calls handled themselves (D38); stays undefined for a Worker that doesn't report them
  for (let i = 0; i < maxCalls; i++) {
    const res = await callWorker(da, action, opts);
    const mine = res.newlyPublished ?? res.newlyRestored;
    if (Array.isArray(mine)) newly = [...(newly ?? []), ...mine];
    onProgress(res);
    if (res.done) return newly === undefined ? res : { ...res, newly };
    if (last && res.remaining >= last.remaining) throw new WorkerError("the server stopped making progress", 0);
    last = res;
  }
  throw new WorkerError("too many steps", 0);
}

const CHANGED = "changed after the check";

/** The pages a finished publish put live: the plan's pages minus the ones the Worker held back for changing after the check. */
export function publishedPaths(plan, result) {
  const changed = new Set((result.held ?? []).filter((h) => h.reason === CHANGED).map((h) => h.path));
  return plan.publish.filter((p) => !changed.has(p));
}
export const changedPaths = (result) => (result.held ?? []).filter((h) => h.reason === CHANGED).map((h) => h.path);

/** The plan the saved decisions make (the Worker plans from the same file with the same rules). */
export const planFor = (state) => planPublish(state.bundle.report, state.decisions, { approveAllClean: state.approveAllClean });

/** A rollback restores what a publish put live: the pages the record says are live, less the ones with nothing to restore. */
export const restoredPaths = (livePaths, result) => livePaths.filter((p) => !(result.needsUnpublish ?? []).includes(p));

/** Add an entry to the published record (D27), returning the updated record in the shape `recordFrom` reads. */
export function withEntry(record, kind, entry) {
  const base = { publishes: [...(record?.publishes ?? [])], restores: [...(record?.restores ?? [])] };
  if (kind === "publish") base.publishes.push({ at: entry.at, by: entry.by, paths: entry.paths });
  else base.restores.push({ at: entry.at, paths: entry.paths, live: true });
  return base;
}

/** Plain words for a failed publish or rollback. The Worker's own message goes under "Technical details", not in the sentence. */
export function workerErrorText(err, action = "publish") {
  const doing = action === "rollback" ? "roll back" : "publish";
  const s = err?.status ?? 0;
  if (s === 401) return `Your da.live sign-in wasn't accepted, so nothing was ${action === "rollback" ? "rolled back" : "published"}. Sign in to da.live again and try once more.`;
  if (s === 403) return `You don't have permission to ${doing} on this site. Ask the site owner for write access, then try again.`;
  if (s === 404) return "The publishing server doesn't know this run. It may not have been submitted for review through the server.";
  if (s === 409) {
    const m = String(err?.message ?? "");
    if (/in progress/i.test(m)) return `Someone is already publishing or rolling back this run, maybe in another tab. Nothing was done here. Wait a moment, then reload this review to see what changed.`;
    if (/rolled back/i.test(m)) return "This run was already rolled back, so it can't be published again. Ask the agent to start a new run.";
    if (/no page is approved/i.test(m)) return "None of the pages are approved for publishing. Approve at least one page and save first.";
    if (/no saved review/i.test(m)) return "The server can't find your saved decisions yet. Save the review and try again.";
    if (/nothing was published/i.test(m)) return "Nothing was published from this run, so there is nothing to roll back.";
    return `The server can't ${doing} this run right now.`;
  }
  if (s === 400 && /not an agent run/.test(String(err?.message))) return "This review didn't come from a run on the publishing server, so it can't be published from here. Use `content-ci publish` instead.";
  if (s === 503) return "Publishing isn't set up on the server yet. Ask whoever runs the Content CI server to finish its setup.";
  if (s >= 500) return `The server couldn't finish. Some pages may already be done; trying again picks up where it stopped.`;
  if (s >= 400) return `The server refused to ${doing} this run (HTTP ${s}). Wait a minute and try again; if it keeps happening, check Technical details.`;
  if (/stopped making progress|too many steps/.test(String(err?.message))) return "The server stopped partway. Some pages may be done; trying again picks up where it stopped.";
  return `Couldn't reach the publishing server. Check your connection and try again; pages already done stay done. If it keeps failing, make sure this panel is opened from da.live.`;
}
