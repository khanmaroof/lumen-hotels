import { $, el } from "./dom.js";

let toastTimer;
export function hideToast() {
  clearTimeout(toastTimer);
  $("toast").replaceChildren();
}
export function showToast(message, actionLabel, onAction) {
  clearTimeout(toastTimer);
  const box = el("div", { class: "toast" }, el("span", {}, message));
  if (actionLabel) box.append(el("button", { type: "button", id: "toast-action", onclick: () => { hideToast(); onAction(); } }, actionLabel));
  $("toast").replaceChildren(box);
  toastTimer = setTimeout(hideToast, 8000);
}
