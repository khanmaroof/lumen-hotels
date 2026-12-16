// Screenshot geometry for the review panel: where a problem box sits on an image, and what to crop when zooming in.
// DOM-free so it can be unit tested (see src/shots.test.ts). The images are the top `imageHeight` px of the page at a
// CSS width (1 px = 1 CSS px), so a rect in page pixels maps straight onto the image.

const pct = (n) => Math.round(n * 1000) / 1000;
const MIN_BOX = 24; // CSS px: the smallest box drawn on a screenshot, so an empty block (height 0) is not a hairline
const rects = (boxes) => boxes.flatMap((b) => [b.rect, b.beforeRect]).filter(Boolean);

/** `rect` grown to at least `MIN_BOX` in each dimension, centred on the original (the result can stick out of the image). */
function minSized(rect) {
  const w = Math.max(rect.w, MIN_BOX);
  const h = Math.max(rect.h, MIN_BOX);
  return { x: rect.x - (w - rect.w) / 2, y: rect.y - (h - rect.h) / 2, w, h };
}

/**
 * A rect as percentages of an image, clipped to it. With `crop` ({y, h} in page px) the percentages are of that
 * full-width strip instead. A rect smaller than 24 px in a dimension (an emptied block has height 0) is first grown
 * to 24 px around its centre, so it stays visible. Null when the rect lies outside the image or the strip.
 * @returns {{left: number, top: number, width: number, height: number} | null}
 */
export function boxStyle(original, imageW, imageH, crop = { y: 0, h: imageH }) {
  const rect = minSized(original);
  const top = Math.max(rect.y, crop.y, 0);
  const bottom = Math.min(rect.y + rect.h, crop.y + crop.h, imageH);
  const left = Math.max(rect.x, 0);
  const right = Math.min(rect.x + rect.w, imageW);
  if (right <= left || bottom <= top) return null; // entirely outside the image or the strip
  return { left: pct((left / imageW) * 100), top: pct(((top - crop.y) / crop.h) * 100), width: pct(((right - left) / imageW) * 100), height: pct(((bottom - top) / crop.h) * 100) };
}

/**
 * The full-width strip of the page to show when zoomed to `boxes`: covers every rect (before and after) with `pad` px
 * around it, at least `minH` and at most `maxH` tall (the top of the problem wins), inside 0..imageH.
 * @returns {{y: number, h: number}}
 */
export function cropFor(boxes, imageH, pad = 24, maxH = Infinity, minH = 0) {
  const all = rects(boxes).filter((r) => r.y <= imageH);
  if (!all.length) return { y: 0, h: Math.min(imageH, maxH) };
  const top = Math.min(...all.map((r) => r.y));
  const bottom = Math.max(...all.map((r) => r.y + r.h));
  let y = Math.max(0, top - pad);
  let end = Math.min(imageH, bottom + pad);
  if (end - y < minH) {
    const grow = (minH - (end - y)) / 2;
    y = Math.max(0, y - grow);
    end = Math.min(imageH, y + minH);
    y = Math.max(0, end - minH);
  }
  if (end - y > maxH) end = y + maxH;
  return { y: Math.round(y), h: Math.round(end) - Math.round(y) };
}

/** Padding and offset (percent of the strip's width) that show only `crop` of a full-width image inside an overflow-hidden wrapper. */
export function cropStyle(crop, imageW) {
  return { paddingBottom: pct((crop.h / imageW) * 100), marginTop: pct((-crop.y / imageW) * 100) };
}

/** Widths (as numbers, narrowest first) that have both a before and an after picture. */
export function availableWidths(shotsForPage) {
  return Object.entries(shotsForPage ?? {})
    .filter(([w, s]) => Number.isFinite(Number(w)) && s?.before && s?.after)
    .map(([w]) => Number(w))
    .sort((a, b) => a - b);
}

/** The issue's boxes that belong to the screenshots at `width`. */
export const boxesFor = (issue, width) => (issue.boxes ?? []).filter((b) => Number(b.width) === Number(width));

/** Number for each issue (its 1-based place in the list), or null when it has no box at any of `widths` (default: any width). */
export function numbering(issues, widths) {
  return issues.map((issue, i) => ((issue.boxes ?? []).some((b) => !widths || widths.includes(Number(b.width))) ? i + 1 : null));
}

/** Width to show for an issue: `current` when it has a box there, else its first width that has a picture. */
export function widthFor(issue, widths, current) {
  if (boxesFor(issue, current).length && widths.includes(current)) return current;
  return widths.find((w) => boxesFor(issue, w).length) ?? current;
}

/** Width to open a page at: Phone on a narrow viewport (under 640 px) when there is a phone picture, else the widest one, unless the first numbered issue only has boxes at a narrower one. */
export function defaultWidth(issues, widths, viewport = Infinity) {
  const phone = widths.find((w) => w < 700);
  if (viewport < 640 && phone !== undefined) return phone;
  const widest = widths[widths.length - 1];
  const first = issues.find((i) => (i.boxes ?? []).some((b) => widths.includes(Number(b.width))));
  return first ? widthFor(first, widths, widest) : widest;
}

const LOOKS = ["health", "visual"]; // checks whose findings are about how the page looks
const looks = (issue) => (issue.tech ?? []).some((t) => LOOKS.includes(t.check));

/** True when the issue is about the words: it has no box anywhere and is not a page-health or visual finding. */
export const aboutTheWords = (issue) => !(issue.boxes ?? []).length && !looks(issue);

/** True when some warn/block issue is a page-health or visual finding. */
export const hasLookProblem = (issues) => issues.some((i) => (i.severity === "warn" || i.severity === "block") && looks(i));
