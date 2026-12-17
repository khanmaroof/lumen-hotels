

export const $ = (id) => document.getElementById(id);
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Tiny DOM helper: el("div", {class: "x"}, child, "text"). Text is always set as text. */
export function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, "");
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid !== false && kid != null) node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return node;
}

export function icon(name, cls = "") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", `i ${cls}`.trim());
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}
export const STATUS_ICON = { blocked: "block", warn: "warn", clean: "ok" };

/** A Spectrum-style ring loader in coral. The words stay for screen readers (and show under the ring when `show` is true). */
export function loader(text, { small = false } = {}) {
  return el("div", { class: `loader-wrap${small ? " small" : ""}`, role: "status", "aria-busy": "true" },
    el("span", { class: "loader", "aria-hidden": "true" }),
    el("p", { class: small ? "visually-hidden" : "loader-text" }, text));
}
