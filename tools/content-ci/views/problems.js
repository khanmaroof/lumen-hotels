// By problem: the list of problems in a review, and one problem across its pages.
import { openProblems, openProblem, overrideGroup, rejectGroup, select, undoGroup, goOverview } from "../actions.js";
import { el, icon, plural } from "../dom.js";
import { STATUS, problemTitle, sectionName } from "../copy.js";
import { findGroup, groupProblems, groupProgress, openItems, overridable, sharedWhy } from "../problems.js";
import { hooks, info, pages, state } from "../state.js";
import { renderOverview } from "./overview.js";
import { beforeAfter } from "./page.js";
import { decisionCell } from "./overview.js";

const ICON = { block: "block", warn: "warn" };
const STATUS_OF = { block: "blocked", warn: "warn" };

/** The review's problems, each across the pages it shows up on. */
export const problemGroups = () => groupProblems(pages(), (p) => info(p).issues, problemTitle);

function listRow(g) {
  const { decided, total } = groupProgress(g, state.decisions);
  return el("li", { class: "prow" },
    el("button", { type: "button", class: "prow-main", id: `prob-${g.key.replace(/\W/g, "-")}`, onclick: () => openProblem(g.key) },
      icon(ICON[g.severity], `i-${STATUS_OF[g.severity]}`),
      el("span", { class: "prow-text" }, el("b", {}, g.title), el("small", {}, sharedWhy(g))),
      el("span", { class: "pill gray" }, plural(total, "page")),
      el("span", { class: `pill ${decided === total ? "green" : "gray"}` }, decided === total ? "All decided" : `${decided} of ${total} decided`)));
}

function list(groups) {
  const by = (sev) => groups.filter((g) => g.severity === sev);
  const section = (sev, title, hint) => {
    const gs = by(sev);
    return gs.length ? el("section", { class: `ovgroup ${STATUS_OF[sev]}`, "aria-labelledby": `pg-${sev}` },
      el("div", { class: "ovhead" }, el("h2", { id: `pg-${sev}` }, icon(ICON[sev], `i-${STATUS_OF[sev]}`), title, el("small", {}, hint(gs)))),
      el("ul", { class: "plist" }, gs.map(listRow))) : "";
  };
  if (!groups.length) return el("p", { class: "muted" }, "No page has a problem. Everything flagged is ready to publish.");
  return [
    section("block", "Blocked", (gs) => `${plural(gs.length, "problem")} that changed something it shouldn't`),
    section("warn", "To look at", (gs) => `${plural(gs.length, "problem")} worth a glance`),
  ];
}

export function renderProblems(back) {
  return renderOverview(back, { problems: list(problemGroups()) });
}

function reasonForm(group, paths) {
  const err = state.overrideError;
  const ta = el("textarea", {
    id: "override-reason", rows: "3", "aria-describedby": err ? "override-help override-error" : "override-help", "aria-invalid": err ? "true" : false,
    oninput: (e) => { state.reason = e.target.value; },
  });
  ta.value = state.reason;
  return el("div", { class: "override", id: "override-form" },
    el("label", { for: "override-reason" }, paths.length === 1 ? "Why should this page go live anyway?" : `Why should these ${paths.length} pages go live anyway?`),
    ta,
    el("p", { class: "help", id: "override-help" }, "Required. Your name and this reason are saved with each page's decision."),
    err ? el("p", { class: "field-error", id: "override-error", role: "alert" }, "Enter a reason to publish anyway.") : "",
    el("div", { class: "decide" },
      el("button", { type: "button", class: "btn negative", id: "override-submit", onclick: () => {
        const reason = state.reason.trim();
        if (!reason) { state.overrideError = true; state.focusId = "override-reason"; hooks.render(); return; }
        overrideGroup(group, paths, reason);
      } }, paths.length === 1 ? "Publish anyway" : `Publish ${paths.length} anyway`),
      el("button", { type: "button", class: "btn quiet", id: "override-cancel", onclick: () => { state.groupOverride = null; state.overrideError = false; state.focusId = "override-all"; hooks.render(); } }, "Cancel")));
}

function pageCard(group, { page, issue }) {
  const idx = pages().indexOf(page);
  const i = info(page);
  const undecidedBlocked = page.status === "blocked" && !state.decisions[page.path];
  const forThis = state.groupOverride === page.path;
  return el("article", { class: "pcard", "aria-labelledby": `pc-${idx}` },
    el("header", {}, el("h2", { id: `pc-${idx}` }, i.name), el("small", {}, [sectionName(page.path), page.path].filter(Boolean).join(" · ")),
      el("span", { class: `pill ${page.status === "blocked" ? "red" : "orange"}` }, STATUS[page.status].label)),
    beforeAfter(issue) ?? "",
    el("div", { class: "decide" }, decisionCell(page, idx),
      undecidedBlocked ? el("button", { type: "button", class: "btn outline sm", id: `override-${idx}`, "aria-expanded": String(forThis), onclick: () => { state.groupOverride = forThis ? null : page.path; state.overrideError = false; state.reason = ""; state.focusId = forThis ? `override-${idx}` : "override-reason"; hooks.render(); } }, "Publish anyway…", el("span", { class: "visually-hidden" }, ` for ${i.name}`)) : "",
      el("button", { type: "button", class: "btn quiet sm", id: `open-${idx}`, onclick: () => select(page.path, "page-title") }, "Open page →", el("span", { class: "visually-hidden" }, ` for ${i.name}`))),
    forThis ? reasonForm(group, [page.path]) : "");
}

export function renderProblem(back) {
  const groups = problemGroups();
  const group = findGroup(groups, state.route.key);
  const toList = el("button", { type: "button", class: "btn quiet back", id: "all-problems", onclick: openProblems }, "← All problems");
  if (!group) {
    return el("main", { class: "overview" }, back, toList, el("h1", { id: "problem-title", tabindex: "-1" }, "This problem isn't in this review"),
      el("p", { class: "muted" }, "It may have been fixed in a newer run. Go back to the list to see the problems that are here."));
  }
  const { decided, total } = groupProgress(group, state.decisions);
  const open = openItems(group, state.decisions);
  const made = (state.groupMade[group.key] ?? []).filter((p) => state.decisions[p]);
  const over = overridable(group, state.decisions).map((x) => x.page.path);
  return el("main", { class: "overview problem", "aria-labelledby": "problem-title" },
    back, toList,
    el("h1", { id: "problem-title", tabindex: "-1" }, group.title),
    el("p", { class: "task" }, `${plural(total, "page")} · ${decided} decided`),
    sharedWhy(group) ? el("p", {}, sharedWhy(group)) : "",
    el("div", { class: "groupbar", role: "group", "aria-label": "Decide every page with this problem" },
      el("button", { type: "button", class: "btn accent", id: "reject-group", disabled: !open.length, onclick: () => rejectGroup(group) },
        open.length === total ? `Reject on all ${total} pages` : open.length ? `Reject on the ${open.length} undecided ${open.length === 1 ? "page" : "pages"}` : "Every page decided"),
      over.length ? el("button", { type: "button", class: "btn outline", id: "override-all", "aria-expanded": String(state.groupOverride === "all"), onclick: () => { const on = state.groupOverride === "all"; state.groupOverride = on ? null : "all"; state.overrideError = false; state.reason = ""; state.focusId = on ? "override-all" : "override-reason"; hooks.render(); } },
        over.length === 1 ? "Publish anyway…" : `Publish ${over.length} blocked anyway…`) : "",
      made.length ? el("button", { type: "button", class: "btn quiet", id: "undo-group", onclick: () => undoGroup(group) }, `Undo for ${plural(made.length, "page")}`) : ""),
    state.groupOverride === "all" ? reasonForm(group, over) : "",
    el("div", { class: "pcards" }, group.items.map((x) => pageCard(group, x))));
}
