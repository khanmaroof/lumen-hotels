// Mode detection and DA storage for the review panel. DOM-free so it can be unit tested (see src/mode.test.ts).
// Runs offline (sample / file load / download) unless loaded as a da.live app with ?cs=<changeSetId>.

import { isReviewId } from "./router.js";
import { LOOKUP_LIMIT, LOOKUP_PARALLEL, digest, listFromDa, pool, recordFrom, standing } from "./reviews.js";

export const SDK_URL = "https://da.live/nx/utils/sdk.js";
export const DA_ADMIN = "https://admin.da.live";
export const bundlePath = (cs) => `/.content-ci/reviews/${cs}.json`;
export const decisionsPath = (cs) => `/.content-ci/decisions/${cs}.json`;
export const publishedPath = (cs) => `/.content-ci/published/${cs}.json`;

/**
 * Inside da.live? Needs ?cs= (a review) or `embedded` (opened from the Apps page, to list reviews), and an SDK that
 * resolves within `timeoutMs`. Offline, with neither, the SDK is not even requested.
 * @returns {Promise<null | {cs: string | null, org: string, repo: string, token: string, context: object, actions?: object}>}
 */
export async function detectDaMode({
  search,
  embedded = false,
  importSdk = (url) => import(url),
  timeoutMs = 8000,
} = {}) {
  const cs = new URLSearchParams(search ?? "").get("cs");
  if (cs ? !isReviewId(cs) : !embedded) return null;
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); });
  try {
    const sdk = await Promise.race([importSdk(SDK_URL).then((m) => m.default), timeout]);
    const { context, token } = sdk ?? {};
    if (!context?.org || !context?.repo || typeof token !== "string" || !token) return null;
    return { cs: cs ?? null, org: context.org, repo: context.repo, token, context, actions: sdk.actions, email: typeof sdk.email === "string" ? sdk.email : "" };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const sourceUrl = (da, path, host = DA_ADMIN) => `${host}/source/${da.org}/${da.repo}${path}`;

/** The fetch to use for DA: the shell's `daFetch` when the SDK has it, else plain fetch with the bearer token. */
export const fetcher = (da) => {
  const df = da?.actions?.daFetch;
  if (typeof df !== "function") return fetch;
  return async (url, init) => { try { return await df(url, init); } catch { return fetch(url, init); } };
};

export async function fetchBundle(da, fetchFn = fetcher(da)) {
  const res = await fetchFn(sourceUrl(da, bundlePath(da.cs)), { headers: { Authorization: `Bearer ${da.token}` } });
  if (!res.ok) throw new Error(`HTTP ${res.status} reading ${bundlePath(da.cs)}`);
  return res.json();
}

/** Where DA serves a stored file (a screenshot in the review bundle is a DA path such as /.content-ci/reviews/<cs>/x.jpg). */
export const imageUrl = (da, path) => sourceUrl(da, path);

/** A screenshot as an object URL (the DA token is a header, so an <img src> cannot fetch it). The caller revokes the URL. */
export async function fetchImage(da, path, fetchFn = fetcher(da)) {
  const res = await fetchFn(imageUrl(da, path), { headers: { Authorization: `Bearer ${da.token}` } });
  if (!res.ok) throw new Error(`HTTP ${res.status} reading ${path}`);
  return URL.createObjectURL(await res.blob());
}

/** Offline, a screenshot is a file next to the sample bundle: "/.content-ci/reviews/cs/x-390-before.jpg" -> "./sample/shots/x-390-before.jpg". */
export const samplePath = (path) => `./sample/shots/${String(path).split("/").pop()}`;

/** decisions.json (as `buildDecisions` writes it) back into panel state. Unknown actions are dropped. */
export function decisionsToState(out) {
  const decisions = {};
  for (const [path, d] of Object.entries(out?.decisions ?? {})) {
    if (d?.action !== "approve" && d?.action !== "reject") continue;
    decisions[path] = { action: d.action, ...(d.override === true ? { override: true } : {}), ...(d.reason ? { reason: String(d.reason) } : {}) };
  }
  return { decisions, approveAllClean: out?.approveAllClean === true };
}

/** decisions.json as stored (with `by`), or null when none was saved. */
export async function fetchDecisionsFile(da, fetchFn = fetcher(da)) {
  const res = await fetchFn(sourceUrl(da, decisionsPath(da.cs)), { headers: { Authorization: `Bearer ${da.token}` } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status} reading ${decisionsPath(da.cs)}`);
  return res.json();
}

/** The published record (D27) as a clean record, or null when `publish` never wrote one (older reviews) or it can't be read. */
export async function fetchPublished(da, fetchFn = fetcher(da)) {
  try {
    const res = await fetchFn(sourceUrl(da, publishedPath(da.cs)), { headers: { Authorization: `Bearer ${da.token}` } });
    return res.ok ? recordFrom(await res.json()) : null;
  } catch {
    return null; // the record is extra: a review without it still opens
  }
}

/**
 * Add one entry to the published record (D27), the way `content-ci publish` and `rollback` do: read the file, append, write it back.
 * Other fields are kept. Throws when DA refuses the write; the caller treats that as "done but not recorded".
 */
export async function appendPublished(da, kind, entry, fetchFn = fetcher(da)) {
  const url = sourceUrl(da, publishedPath(da.cs));
  const headers = { Authorization: `Bearer ${da.token}` };
  const res = await fetchFn(url, { headers });
  let file = {};
  if (res.ok) {
    try { file = await res.json(); } catch { throw new Error(`The record at ${publishedPath(da.cs)} can't be read`); } // an unreadable file is left alone, as the CLI does
  } else if (res.status !== 404) throw new Error(`HTTP ${res.status} reading ${publishedPath(da.cs)}`);
  const key = kind === "publish" ? "publishes" : "restores";
  const next = { changeSetId: da.cs, ...file, [key]: [...(Array.isArray(file[key]) ? file[key] : []), kind === "publish" ? { at: entry.at, by: entry.by, paths: entry.paths } : { at: entry.at, paths: entry.paths, live: true }] };
  const form = new FormData();
  form.append("data", new Blob([`${JSON.stringify(next, null, 2)}\n`], { type: "application/json" }));
  const put = await fetchFn(url, { method: "PUT", headers, body: form });
  if (!put.ok) throw new Error(`HTTP ${put.status} writing ${publishedPath(da.cs)}`);
}

/** Decisions saved earlier for this change set, so reopening a review shows them; null when none were saved. */
export async function fetchDecisions(da, fetchFn = fetcher(da)) {
  const out = await fetchDecisionsFile(da, fetchFn);
  return out ? decisionsToState(out) : null;
}

/** The site's reviews, newest first: [{cs, lastModified}]. No reviews folder yet is an empty list. */
export async function listReviews(da, fetchFn = fetcher(da)) {
  const res = await fetchFn(`${DA_ADMIN}/list/${da.org}/${da.repo}/.content-ci/reviews`, { headers: { Authorization: `Bearer ${da.token}` } });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`HTTP ${res.status} listing /.content-ci/reviews`);
  return listFromDa(await res.json());
}

export async function saveDecisions(da, out, fetchFn = fetcher(da)) {
  const form = new FormData();
  form.append("data", new Blob([`${JSON.stringify(out, null, 2)}\n`], { type: "application/json" }));
  const res = await fetchFn(sourceUrl(da, decisionsPath(da.cs)), {
    method: "PUT",
    headers: { Authorization: `Bearer ${da.token}` },
    body: form,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} writing ${decisionsPath(da.cs)}`);
}

/** Signed-in user from the SDK context, else from the token's own claims (decoded locally, never sent or logged). */
export function reviewerFromSdk(da) {
  if (/^[^@\s]+@[^@\s]+$/.test(da.email ?? "")) return da.email; // the shell sends the signed-in email (shell.js); the IMS id stays in the token
  const u = da.context?.user;
  const fromCtx = typeof u === "string" ? u : (u?.email ?? u?.name);
  if (fromCtx) return String(fromCtx);
  try {
    const part = da.token.split(".")[1];
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    const c = JSON.parse(json);
    return c.email ?? c.preferred_username ?? c.name ?? c.user_id ?? "";
  } catch {
    return "";
  }
}

/** decisions.json as `content-ci publish` reads it. */
export function buildDecisions(state, by, note = "") {
  const decisions = {};
  for (const [path, d] of Object.entries(state.decisions)) {
    decisions[path] = { action: d.action, by, ...(d.override ? { override: true } : {}), ...(d.reason ? { reason: d.reason } : {}) };
  }
  return { changeSetId: state.bundle.changeSet.id, approveAllClean: state.approveAllClean, decisions, ...(String(note).trim() ? { note: String(note).trim() } : {}) };
}

export const publishCommand = (cs) => `content-ci publish --change-set ${cs}`;

/** Read the newest reviews' bundles and decisions (a few at a time) and call `onItem` as each lands, so the landing fills in. */
export async function loadSummaries(da, items, { limit = LOOKUP_LIMIT, parallel = LOOKUP_PARALLEL, fetchFn = fetcher(da), onItem = () => {} } = {}) {
  await pool(items.slice(0, limit), parallel, async (it) => {
    const one = { ...da, cs: it.cs };
    try {
      it.digest = digest(await fetchBundle(one, fetchFn));
      const record = await fetchPublished(one, fetchFn);
      try {
        it.standing = standing(it.digest, await fetchDecisionsFile(one, fetchFn), record);
      } catch {
        it.standing = record ? standing(it.digest, null, record) : null; // decisions unreadable: shown as "Open", not as waiting
      }
    } catch (err) {
      it.error = err.message;
    }
    onItem(it);
  });
}

/** Can this user write decisions? Read from the rights DA reports for the decisions folder; null when it does not say (saving is then allowed and DA decides). */
export async function fetchCanWrite(da, fetchFn = fetcher(da)) {
  try {
    const res = await fetchFn(`${DA_ADMIN}/list/${da.org}/${da.repo}/.content-ci/decisions`, { headers: { Authorization: `Bearer ${da.token}` } });
    if (res.status === 403) return false;
    const rights = res.headers?.get?.("x-da-actions");
    return rights ? /=.*\bwrite\b/.test(rights) : null;
  } catch {
    return null;
  }
}
