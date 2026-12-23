import { select } from "../actions.js";
import { $, el, loader } from "../dom.js";
import { hooks, info, state } from "../state.js";
import { fetchImage, samplePath } from "../mode.js";
import { availableWidths, boxesFor, boxStyle, cropFor, cropStyle, defaultWidth, hasLookProblem, numbering, widthFor } from "../shots.js";

export const shotUrls = new Map(); // DA path -> URL an <img> can show (object URL in da.live, the sample file offline)
export const shotState = new Map(); // DA path -> "loading" | "error"
let shotGen = 0;

export function resetShots() {
  for (const u of shotUrls.values()) if (u.startsWith("blob:")) URL.revokeObjectURL(u);
  shotUrls.clear();
  shotState.clear();
  shotGen++;
}

export const preload = (url) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(url);
  img.onerror = () => reject(new Error(`could not read ${url}`));
  img.src = url;
});

/** Start reading a screenshot once; the panel renders again when it is there. */
export function loadShot(path) {
  if (shotUrls.has(path) || shotState.has(path)) return;
  shotState.set(path, "loading");
  const gen = shotGen;
  (state.da ? fetchImage(state.da, path) : preload(samplePath(path)))
    .then((url) => {
      if (gen === shotGen) { shotUrls.set(path, url); shotState.delete(path); } else if (url.startsWith("blob:")) URL.revokeObjectURL(url);
    })
    .catch(() => { if (gen === shotGen) shotState.set(path, "error"); })
    .then(() => { if (gen === shotGen) hooks.render(); });
}

/** What the screenshots of a page offer: widths, issue numbers, and the width shown now. */
export function shotInfo(page) {
  const widths = availableWidths(state.bundle.screenshots?.[page.path]);
  const { issues } = info(page);
  const width = widths.includes(state.shotWidth) ? state.shotWidth : defaultWidth(issues, widths, window.innerWidth);
  return { shots: state.bundle.screenshots?.[page.path], widths, width, nums: widths.length ? numbering(issues, widths) : issues.map(() => null) };
}

export function zoomIssue(page, n) {
  const sh = shotInfo(page);
  if (state.zoom?.path === page.path && state.zoom.n === n) state.zoom = null;
  else {
    state.zoom = { path: page.path, n };
    state.shotWidth = widthFor(info(page).issues[n - 1], sh.widths, sh.width);
    state.reveal = true;
  }
  state.focusId = `zoom-${n}`;
  hooks.render();
}

export const SCREEN = (width) => (width < 700 ? "a phone" : "a computer");
export const ZOOM_LIMITS = (width) => (width < 700 ? { maxH: 560, minH: 160 } : { maxH: 600, minH: 200 });

/** One picture with the problem boxes over it; `crop` ({y, h} in page px) shows just that strip of it. */
export function shotFrame(page, sh, which, crop, zoomN) {
  const { issues } = info(page);
  const shot = sh.shots[sh.width];
  const h = shot.imageHeight[which];
  const label = which === "before" ? "Before" : "After";
  const alt = `${label}${zoomN ? `, zoomed to problem ${zoomN}` : ""}: ${info(page).name} on ${SCREEN(sh.width)}`;
  const img = el("img", { src: shotUrls.get(shot[which]), alt, width: sh.width, height: h });
  const boxes = issues.flatMap((issue, k) => {
    const n = sh.nums[k];
    if (!n || (zoomN && n !== zoomN)) return [];
    return boxesFor(issue, sh.width).flatMap((b) => {
      const style = boxStyle(which === "before" ? (b.beforeRect ?? b.rect) : b.rect, sh.width, h, crop ?? { y: 0, h });
      if (!style) return [];
      const badge = el("b", zoomN ? {} : { onclick: () => zoomIssue(page, n) }, String(n));
      return [el("div", {
        class: `box${zoomN ? "" : " zoomable"}`, "aria-hidden": "true",
        style: `left:${style.left}%;top:${style.top}%;width:${style.width}%;height:${style.height}%`,
      }, badge)];
    });
  });
  if (!crop) return el("div", { class: "shot" }, img, boxes);
  const cs = cropStyle(crop, sh.width);
  img.style.marginTop = `${cs.marginTop}%`;
  return el("div", { class: "shot crop", style: `padding-bottom:${cs.paddingBottom}%` }, img, boxes);
}

export function renderShots(page, sh) {
  const { widths, width, shots } = sh;
  const shot = shots[width];
  const phone = width < 700;
  const { issues } = info(page);
  const zoomed = state.zoom?.path === page.path && issues[state.zoom.n - 1] && boxesFor(issues[state.zoom.n - 1], width).length ? state.zoom.n : 0;
  const paths = [shot.before, shot.after];
  paths.forEach(loadShot);
  const ready = paths.every((p) => shotUrls.has(p));

  const head = el("div", { class: "shots-head" }, el("h2", { id: "shots-title" }, "How it looks"), el("div", { class: "shots-tools" },
    widths.length > 1 ? el("div", { class: "seg", role: "group", "aria-label": "Screen size" }, widths.map((w) => el("button", {
      type: "button", id: `shots-w-${w}`, "aria-pressed": String(w === width),
      onclick: () => {
        state.shotWidth = w;
        const z = state.zoom?.path === page.path ? issues[state.zoom.n - 1] : null;
        if (z && !boxesFor(z, w).length) state.zoom = null;
        state.focusId = `shots-w-${w}`;
        hooks.render();
      },
    }, w < 700 ? "Phone" : "Computer"))) : "",
    el("div", { class: "seg", role: "group", "aria-label": "View" },
      [["side", "Side by side"], ["swipe", "Swipe"], ["flip", "Flip"]].map(([v, t]) => el("button", {
        type: "button", id: `shots-view-${v}`, "aria-pressed": String(state.shotView === v),
        onclick: () => { state.shotView = v; state.focusId = `shots-view-${v}`; hooks.render(); },
      }, t)))));

  const stage = el("div", { class: `stage${ready ? "" : " pending"}`, tabindex: "0", role: "region", "aria-label": "Screenshots of the page" });
  let extra = "";
  if ([...paths].some((p) => shotState.get(p) === "error")) {
    stage.append(el("p", { class: "field-error", role: "alert" }, "The screenshots couldn't be loaded."));
  } else if (!paths.every((p) => shotUrls.has(p))) {
    stage.append(loader("Loading screenshots…"));
  } else {
    let crop;
    if (zoomed) {
      const boxes = boxesFor(issues[zoomed - 1], width);
      crop = cropFor(boxes, Math.max(shot.imageHeight.before, shot.imageHeight.after), 24, ZOOM_LIMITS(width).maxH, ZOOM_LIMITS(width).minH);
    }
    const frame = (which) => shotFrame(page, sh, which, crop, zoomed);
    const fig = (which, node) => el("figure", { class: "fig" }, el("figcaption", {}, which === "before" ? "Live now" : "After the change"), node);
    if (state.shotView === "swipe") {
      const swipe = el("div", { class: `swipe${phone ? " phone" : ""}`, style: `--cut:${state.shotSwipe}%` },
        el("div", { class: "swipe-before" }, frame("before")), el("div", { class: "swipe-after" }, frame("after")), el("i", { class: "swipe-line", "aria-hidden": "true" }));
      const range = el("input", {
        type: "range", id: "shots-swipe", min: "0", max: "100", step: "1", value: String(state.shotSwipe), "aria-valuetext": `${state.shotSwipe}% before`,
        oninput: (e) => {
          state.shotSwipe = Number(e.target.value);
          e.target.setAttribute("aria-valuetext", `${state.shotSwipe}% before`);
          swipe.style.setProperty("--cut", `${state.shotSwipe}%`);
        },
      });
      const setCut = (v) => {
        state.shotSwipe = Math.max(0, Math.min(100, Math.round(v)));
        range.value = String(state.shotSwipe);
        range.setAttribute("aria-valuetext", `${state.shotSwipe}% before`);
        swipe.style.setProperty("--cut", `${state.shotSwipe}%`);
      };
      const drag = (e) => { const r = swipe.getBoundingClientRect(); setCut(((e.clientX - r.left) / r.width) * 100); };
      swipe.addEventListener("pointerdown", (e) => { if (e.button) return; swipe.setPointerCapture(e.pointerId); drag(e); });
      swipe.addEventListener("pointermove", (e) => { if (swipe.hasPointerCapture(e.pointerId)) drag(e); });
      swipe.addEventListener("dragstart", (e) => e.preventDefault()); // else the browser drags the image and cancels the pointer
      stage.append(swipe);
      extra = el("div", { class: "shots-ctl" }, el("label", { for: "shots-swipe" }, "Move divider between before and after"), range,
        el("span", { class: "muted" }, "Before is on the left of the line, After on the right."));
    } else if (state.shotView === "flip") {
      const which = state.shotFlip;
      stage.append(el("div", { class: `flip${phone ? " phone" : ""}` }, fig(which, frame(which))));
      extra = el("div", { class: "shots-ctl" }, el("button", {
        type: "button", class: "btn secondary", id: "shots-flip",
        onclick: () => {
          const old = $("shots")?.querySelector(".stage");
          const keep = { top: old?.scrollTop ?? 0, left: old?.scrollLeft ?? 0 };
          state.shotFlip = which === "before" ? "after" : "before";
          state.focusId = "shots-flip";
          hooks.render();
          const now = $("shots")?.querySelector(".stage");
          if (now) { now.scrollTop = keep.top; now.scrollLeft = keep.left; }
        },
      }, `Show ${which === "before" ? "after" : "before"}`), el("span", { class: "muted" }, `Showing ${which}.`));
    } else {
      stage.append(el("div", { class: `pair${phone ? " phone" : ""}${zoomed && !phone ? " stack" : ""}` },
        fig("before", frame("before")), fig("after", frame("after"))));
    }
  }
  const caps = [
    zoomed ? el("p", { class: "cap" }, `Zoomed to problem ${zoomed}. `, el("button", {
      type: "button", class: "btn quiet", id: "zoom-reset", onclick: () => { state.zoom = null; state.focusId = `zoom-${zoomed}`; hooks.render(); },
    }, "Show the whole page")) : "",
    el("p", { class: "cap" }, "Screenshots from when the check ran."),
    hasLookProblem(issues) ? "" : el("p", { class: "cap" }, "No visual problems were found. The screenshots are here if you want to look."),
  ];
  return el("section", { class: "shots", id: "shots", "aria-labelledby": "shots-title" }, head, stage, extra, caps);
}
