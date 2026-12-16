// Text diffing for the review panel: word diff, before/after segment alignment, finding lookup. DOM-free so it can be unit tested (see src/diff.test.ts).

/** Collapse whitespace (including nbsp) and trim. */
export const normalise = (s) => String(s ?? "").replace(/[\s ]+/g, " ").trim();

const words = (s) => normalise(s).split(" ").filter(Boolean);
// Comparison form of a word: lower-case, punctuation stripped.
const key = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const keys = (s) => words(s).map(key).filter(Boolean);

/** LCS table: t[i][j] = LCS length of a[i..] and b[j..]. */
function lcsTable(a, b) {
  const t = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    }
  }
  return t;
}

/**
 * Word-level diff. Adjacent words with the same op are joined with single spaces.
 * @returns {{op: "same" | "del" | "ins", text: string}[]}
 */
export function wordDiff(a, b) {
  const x = words(a);
  const y = words(b);
  const t = lcsTable(x, y);
  const parts = [];
  let dels = [];
  let inss = [];
  let same = [];
  const flush = () => {
    if (same.length) parts.push({ op: "same", text: same.join(" ") });
    if (dels.length) parts.push({ op: "del", text: dels.join(" ") });
    if (inss.length) parts.push({ op: "ins", text: inss.join(" ") });
    same = [];
    dels = [];
    inss = [];
  };
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      // A run of changes ends here: emit it (deletions first) before collecting equal words.
      if (dels.length || inss.length) flush();
      same.push(x[i]);
      i++;
      j++;
    } else {
      if (same.length) flush();
      if (j >= y.length || (i < x.length && t[i + 1][j] >= t[i][j + 1])) dels.push(x[i++]);
      else inss.push(y[j++]);
    }
  }
  flush();
  return parts;
}

/** Share of words in common, 0..1 (2 * LCS / total words, case and punctuation ignored). */
export function similarity(a, b) {
  const x = keys(a);
  const y = keys(b);
  if (!x.length && !y.length) return 1;
  if (!x.length || !y.length) return 0;
  return (2 * lcsTable(x, y)[0][0]) / (x.length + y.length);
}

const EDITED = 0.5;
const REWORDED = 0.3;

/**
 * Pair before and after segments, in after document order.
 * Removed segments sit right after the paired segment that preceded them in the old page.
 * @param {{block: string, heading: boolean, text: string}[]} before
 * @param {{block: string, heading: boolean, text: string}[]} after
 * @returns {{block: string, heading: boolean, before: string | null, after: string | null, kind: "same" | "edited" | "reworded" | "added" | "removed"}[]}
 */
export function alignSegments(before, after) {
  const pairOf = new Array(after.length).fill(-1); // after index -> before index
  const taken = new Array(before.length).fill(false);
  const pair = (ai, bi) => {
    pairOf[ai] = bi;
    taken[bi] = true;
  };
  // 1. Identical text, same block preferred.
  const norm = (s) => normalise(s.text);
  for (const sameBlock of [true, false]) {
    after.forEach((a, ai) => {
      if (pairOf[ai] >= 0) return;
      const bi = before.findIndex((b, i) => !taken[i] && norm(b) === norm(a) && (!sameBlock || b.block === a.block));
      if (bi >= 0) pair(ai, bi);
    });
  }
  // 2. Within a block, greedily pair the most similar remainders.
  const cands = [];
  after.forEach((a, ai) => {
    if (pairOf[ai] >= 0) return;
    before.forEach((b, bi) => {
      if (taken[bi] || b.block !== a.block) return;
      const s = similarity(b.text, a.text);
      if (s >= REWORDED) cands.push({ ai, bi, s });
    });
  });
  cands.sort((p, q) => q.s - p.s || p.ai - q.ai || p.bi - q.bi);
  for (const c of cands) if (pairOf[c.ai] < 0 && !taken[c.bi]) pair(c.ai, c.bi);

  // Removed segments: anchor to the after index of the nearest earlier paired before segment (-1 = start).
  const afterOf = new Map(pairOf.map((bi, ai) => [bi, ai]));
  const removed = new Map();
  let anchor = -1;
  before.forEach((b, bi) => {
    if (taken[bi]) {
      anchor = afterOf.get(bi);
    } else {
      if (!removed.has(anchor)) removed.set(anchor, []);
      removed.get(anchor).push(b);
    }
  });
  const gone = (b) => ({ block: b.block, heading: b.heading, before: b.text, after: null, kind: "removed" });

  const out = (removed.get(-1) ?? []).map(gone);
  after.forEach((a, ai) => {
    const bi = pairOf[ai];
    let kind = "added";
    if (bi >= 0) {
      const s = norm(before[bi]) === norm(a) ? 1 : similarity(before[bi].text, a.text);
      kind = norm(before[bi]) === norm(a) ? "same" : s >= EDITED ? "edited" : "reworded";
    }
    out.push({ block: a.block, heading: a.heading, before: bi >= 0 ? before[bi].text : null, after: a.text, kind });
    for (const b of removed.get(ai) ?? []) out.push(gone(b));
  });
  return out;
}

/** First segment whose text contains the needle: case-sensitive match first, then case-insensitive. Null if none. */
export function findSegment(segments, needle) {
  const n = normalise(needle);
  if (!n) return null;
  const exact = segments.find((s) => normalise(s.text).includes(n));
  if (exact) return exact;
  const lower = n.toLowerCase();
  return segments.find((s) => normalise(s.text).toLowerCase().includes(lower)) ?? null;
}

/**
 * Split text around the first occurrence of the needle (case-insensitive fallback).
 * @returns {{text: string, mark: boolean}[]}
 */
export function splitMark(text, needle) {
  const t = String(text ?? "");
  const n = normalise(needle);
  let at = n ? t.indexOf(n) : -1;
  if (at < 0 && n) at = t.toLowerCase().indexOf(n.toLowerCase());
  if (at < 0) return [{ text: t, mark: false }];
  return [
    { text: t.slice(0, at), mark: false },
    { text: t.slice(at, at + n.length), mark: true },
    { text: t.slice(at + n.length), mark: false },
  ].filter((p) => p.text);
}
