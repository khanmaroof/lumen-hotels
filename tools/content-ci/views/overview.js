// The overview of one review: what was asked, the verdict, and every page in three groups with a decision on each row.
import { bulk, clearPicks, decideHere, goOverview, goThroughOthers, openProblems, pick, select, toggleApproveAll, undoHere } from "../actions.js";
import { $, el, icon, plural } from "../dom.js";
import { STATUS, decisionLabel, sectionName, summary } from "../copy.js";
import { decidedCount, groupPages, matchPages, mayChangeText, protectedText, restorePointText, verdictLine } from "../progress.js";
import { PILL, formatDate, hooks, info, pages, readyCount, run, state } from "../state.js";

const FIRST_ROWS = 4;
const HINT = {
  blocked: (n) => `${plural(n, "page")} changed something ${n === 1 ? "it" : "they"} shouldn't. To publish one anyway, open its details and give a reason.`,
  warn: (n) => `${n} probably fine, worth a glance`,
  clean: (n) => `${n} only changed wording the way the request asked.`,
};
const ICON = { blocked: "block", warn: "warn", clean: "ok" };

/** "9 pages, 17 Dec 2026, 10:00" (and what a restore did since), from the published record. */
function publishedAbout(rec) {
  const first = rec.publishes[0];
  const count = new Set(rec.publishes.flatMap((e) => e.paths)).size;
  const restored = new Set(rec.restores.flatMap((e) => e.paths)).size;
  return `${plural(count, "page")}, ${formatDate(first.at)}${restored ? ` (${restored} restored since)` : ""}`;
}

const bar = (s) => el("div", { class: "bar", "aria-hidden": "true" }, s.parts.filter((p) => p.n > 0).map((p) => el("i", { class: `bg-${p.key}`, style: `flex:${p.n}` })));

/** The heading block: the task, "About this request" and the verdict. */
export function renderOverviewTop() {
  const r = run();
  const rs = state.bundle.report.summary;
  const s = summary(rs);
  const decided = decidedCount(pages(), state.decisions, state.approveAllClean);
  const n = readyCount();
  const prot = protectedText(r.protected);
  const restore = restorePointText(r.restorePoint, r.paths?.length ?? rs.pages);
  const about = [
    ["Agent", `${r.agent.name ?? r.agent.id}${r.model ? ` (${r.model})` : ""}`],
    ["May change", mayChangeText(r.allowedChanges)],
    ...(prot ? [["Protected", prot]] : []),
    ...(restore ? [["Restore point", restore]] : []),
    ...(state.published?.publishes.length ? [["Published", publishedAbout(state.published)]] : []),
  ];
  const approve = !rs.clean
    ? el("span", { class: "muted" }, "No pages are ready to publish yet")
    : state.approveAllClean
      ? el("button", { type: "button", class: "btn done", id: "approve-all", "aria-pressed": "true", onclick: toggleApproveAll }, icon("check", "sm"), `${plural(n, "ready page")} approved`)
      : el("button", { type: "button", class: "btn accent", id: "approve-all", disabled: n === 0, onclick: toggleApproveAll }, `Approve ${plural(n, "ready page")}`);
  const others = rs.warn + rs.blocked;
  return [
    el("h1", {}, el("q", {}, r.task)),
    el("p", { class: "task" }, `${r.agent.name ?? r.agent.id} · ${formatDate(r.startedAt)}`),
    el("section", { class: "about", "aria-label": "About this request" }, el("h2", {}, "About this request"), el("dl", {}, about.flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v)]))),
    el("div", { class: "verdict" },
      el("div", { class: "big" }, verdictLine({ pages: rs.pages, clean: rs.clean, warn: rs.warn, blocked: rs.blocked })),
      el("div", {}, bar(s), el("div", { class: "legend" }, s.parts.map((p) => el("span", {}, el("span", { class: `dot bg-${p.key}` }), el("b", {}, p.n), ` ${p.text}`)), el("span", { class: "muted" }, `${decided} of ${rs.pages} decided`))),
      el("div", { class: "verdict-actions" }, approve, others ? el("button", { type: "button", class: "btn quiet", id: "go-through", onclick: goThroughOthers }, `Go through the ${others} others one by one →`) : "")),
  ];
}

export function decisionCell(page, idx) {
  const d = state.decisions[page.path];
  const approvedAll = page.status === "clean" && state.approveAllClean;
  const label = decisionLabel(d, { approvedAll });
  const name = info(page).name;
  const reject = (id) => el("button", { type: "button", class: "btn secondary sm", id, "aria-label": `Reject ${name}`, onclick: () => decideHere(page, { action: "reject" }, `undo-${idx}`) }, "Reject");
  if (d) return el("span", { class: "decision" }, el("span", { class: `pill ${d.action === "reject" ? "gray" : "green"}` }, label), el("button", { type: "button", class: "btn quiet sm", id: `undo-${idx}`, "aria-label": `Undo the decision on ${name}`, onclick: () => undoHere(page, `rej-${idx}`) }, "Undo"));
  if (approvedAll) return el("span", { class: "decision" }, el("span", { class: "pill green" }, label), reject(`rej-${idx}`));
  return el("span", { class: "decision" },
    page.status === "blocked" ? "" : el("button", { type: "button", class: "btn secondary sm", id: `app-${idx}`, "aria-label": `Approve ${name}`, onclick: () => decideHere(page, { action: "approve" }, `undo-${idx}`) }, "Approve"),
    reject(`rej-${idx}`));
}

function row(page) {
  const idx = pages().indexOf(page);
  const i = info(page);
  return el("tr", {},
    el("td", { class: "pick" }, el("input", { type: "checkbox", id: `pick-${idx}`, checked: Boolean(state.picked[page.path]), "aria-label": `Select ${i.name}`, onchange: (e) => pick(page.path, e.target.checked) })),
    el("th", { scope: "row", class: "pg" }, el("span", { class: "t" }, i.name), el("small", {}, [sectionName(page.path), page.path].filter(Boolean).join(" · "))),
    el("td", {}, i.reason),
    el("td", {}, decisionCell(page, idx)),
    el("td", {}, el("button", { type: "button", class: "btn quiet sm", id: `details-${idx}`, "aria-label": `Details for ${i.name}`, onclick: () => select(page.path, "page-title") }, "Details →")));
}

function group(status, all) {
  if (!all.length) return "";
  const q = state.ovQuery.trim();
  const shown = matchPages(all, q, (p) => `${info(p).name} ${p.path} ${info(p).reason}`);
  const more = state.ovMore[status] || Boolean(q);
  const limit = status === "clean" ? 0 : FIRST_ROWS;
  const visible = more ? shown : shown.slice(0, limit);
  const rest = shown.length - visible.length;
  const head = el("h2", {}, icon(ICON[status], `i-${status}`), STATUS[status].label, el("small", {}, HINT[status](all.length)));
  const toggle = rest > 0
    ? el("button", { type: "button", class: "btn quiet", id: `more-${status}`, "aria-expanded": "false", onclick: () => { state.ovMore[status] = true; state.focusId = `more-${status}`; hooks.render(); } },
      status === "clean" ? `Show ${plural(rest, "page")}` : `Show ${rest} more ${status === "blocked" ? "blocked " : ""}${rest === 1 ? "page" : "pages"}`)
    : state.ovMore[status] && !q && (status === "clean" || shown.length > FIRST_ROWS)
      ? el("button", { type: "button", class: "btn quiet", id: `more-${status}`, "aria-expanded": "true", onclick: () => { state.ovMore[status] = false; state.focusId = `more-${status}`; hooks.render(); } }, "Show fewer")
      : "";
  const table = visible.length
    ? el("table", { class: "ov" },
      el("thead", {}, el("tr", {}, [el("span", { class: "visually-hidden" }, "Select"), "Page", "What changed", "Your decision", el("span", { class: "visually-hidden" }, "Details")].map((h) => el("th", { scope: "col" }, h)))),
      el("tbody", {}, visible.map(row)))
    : "";
  const bulkAll = status === "clean" && more && !state.approveAllClean ? el("button", { type: "button", class: "btn secondary", id: "approve-all-2", onclick: toggleApproveAll }, `Approve all ${all.length}`) : "";
  return el("section", { class: `ovgroup ${status}`, "aria-labelledby": `grp-${status}` }, el("div", { class: "ovhead", id: `grp-${status}` }, head, bulkAll), table, toggle);
}

export function renderOverview(back = "", { problems = null } = {}) {
  const g = groupPages(pages());
  const n = Object.keys(state.picked).length;
  const picks = n
    ? el("div", { class: "bulkbar", role: "region", "aria-label": "Selected pages" },
      el("b", {}, `${n} selected`),
      el("button", { type: "button", class: "btn accent sm", onclick: () => bulk("approve") }, "Approve"),
      el("button", { type: "button", class: "btn secondary sm", onclick: () => bulk("reject") }, "Reject"),
      el("button", { type: "button", class: "btn quiet sm", onclick: clearPicks }, "Clear"))
    : "";
  const find = el("input", {
    type: "search", id: "find-page", value: state.ovQuery, placeholder: "Find a page", "aria-label": "Find a page",
    oninput: (e) => { state.ovQuery = e.target.value; state.focusId = "find-page"; const at = e.target.selectionStart; hooks.render(); const f = $("find-page"); f?.setSelectionRange?.(at, at); },
  });
  const mode = (key, label, on, go) => el("button", { type: "button", id: `ov-by-${key}`, "aria-pressed": String(on), onclick: go }, label);
  const switcher = el("div", { class: "seg", role: "group", "aria-label": "Group pages" },
    mode("page", "By page", !problems, goOverview), mode("problem", "By problem", Boolean(problems), openProblems));
  return el("main", { class: "overview" }, el("header", { class: "ovtop" }, back, ...renderOverviewTop()),
    problems ? el("div", { class: "ovtools" }, switcher) : el("div", { class: "ovtools" }, switcher, find, picks),
    problems ?? ["blocked", "warn", "clean"].map((s) => group(s, g[s])));
}
