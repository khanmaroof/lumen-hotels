// Mode detection and DA storage for the review panel. DOM-free so it can be unit tested (see src/mode.test.ts).
// Runs offline (sample / file load / download) unless loaded as a da.live app with ?cs=<changeSetId>.

export const SDK_URL = "https://da.live/nx/utils/sdk.js";
export const DA_ADMIN = "https://admin.da.live";
export const bundlePath = (cs) => `/.content-ci/reviews/${cs}.json`;
export const decisionsPath = (cs) => `/.content-ci/decisions/${cs}.json`;
const CS_RE = /^[A-Za-z0-9._-]+$/;

/**
 * Inside da.live? Needs ?cs= and an SDK that resolves within `timeoutMs`.
 * @returns {Promise<null | {cs: string, org: string, repo: string, token: string, context: object}>}
 */
export async function detectDaMode({
  search,
  importSdk = (url) => import(url),
  timeoutMs = 3000,
} = {}) {
  const cs = new URLSearchParams(search ?? "").get("cs");
  if (!cs || !CS_RE.test(cs)) return null;
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); });
  try {
    const sdk = await Promise.race([importSdk(SDK_URL).then((m) => m.default), timeout]);
    const { context, token } = sdk ?? {};
    if (!context?.org || !context?.repo || typeof token !== "string" || !token) return null;
    return { cs, org: context.org, repo: context.repo, token, context };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const sourceUrl = (da, path, host = DA_ADMIN) => `${host}/source/${da.org}/${da.repo}${path}`;

export async function fetchBundle(da, fetchFn = fetch) {
  const res = await fetchFn(sourceUrl(da, bundlePath(da.cs)), { headers: { Authorization: `Bearer ${da.token}` } });
  if (!res.ok) throw new Error(`HTTP ${res.status} reading ${bundlePath(da.cs)}`);
  return res.json();
}

/** Where DA serves a stored file (a screenshot in the review bundle is a DA path such as /.content-ci/reviews/<cs>/x.jpg). */
export const imageUrl = (da, path) => sourceUrl(da, path);

/** A screenshot as an object URL (the DA token is a header, so an <img src> cannot fetch it). The caller revokes the URL. */
export async function fetchImage(da, path, fetchFn = fetch) {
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

/** Decisions saved earlier for this change set, so reopening a review shows them; null when none were saved. */
export async function fetchDecisions(da, fetchFn = fetch) {
  const res = await fetchFn(sourceUrl(da, decisionsPath(da.cs)), { headers: { Authorization: `Bearer ${da.token}` } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status} reading ${decisionsPath(da.cs)}`);
  return decisionsToState(await res.json());
}

export async function saveDecisions(da, out, fetchFn = fetch) {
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
export function buildDecisions(state, by) {
  const decisions = {};
  for (const [path, d] of Object.entries(state.decisions)) {
    decisions[path] = { action: d.action, by, ...(d.override ? { override: true } : {}), ...(d.reason ? { reason: d.reason } : {}) };
  }
  return { changeSetId: state.bundle.changeSet.id, approveAllClean: state.approveAllClean, decisions };
}

export const publishCommand = (cs) => `content-ci publish --change-set ${cs}`;
