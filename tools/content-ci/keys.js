// Keyboard review on a page screen: J next, K previous, A approve, R reject. DOM-free so it can be unit tested (see src/keys.test.ts).
export const KEYS_LEGEND = "Keys: R reject · A approve · J / K next or previous page";

const TYPING = ["INPUT", "TEXTAREA", "SELECT"];

/** @returns {"next" | "prev" | "approve" | "reject" | null} */
export function keyAction(e) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return null;
  const t = e.target;
  if (t && (TYPING.includes(t.tagName) || t.isContentEditable)) return null;
  return { j: "next", k: "prev", a: "approve", r: "reject" }[String(e.key).toLowerCase()] ?? null;
}
