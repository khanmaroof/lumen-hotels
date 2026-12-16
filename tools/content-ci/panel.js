import { planPublish } from "./plan.js";
import { buildDecisions, detectDaMode, fetchBundle, fetchDecisions, publishCommand, reviewerFromSdk, saveDecisions } from "./mode.js";
import {
  STATUS, decisionLabel, loadErrorText, maskEmail, outcome, pageName, pageIssues, pageReason, saveErrorText, sectionName, summary,
} from "./copy.js";
import { alignSegments, splitMark, wordDiff } from "./diff.js";

const ORDER = ["blocked", "warn", "clean"];
const PILL = { blocked: "red", warn: "orange", clean: "green" };
const params = new URLSearchParams(location.search);
if (params.get("theme") === "dark") document.documentElement.style.colorScheme = "dark";

const state = {
  view: "loading", // loading | error | empty | review
  bundle: null,
  decisions: {}, // path -> {action, override?, reason?}
  approveAllClean: false,
  selected: null,
  reviewer: "",
  da: null, // {cs, org, repo, token, context} when running as a da.live app
  saving: false,
  saved: null, // {by, at, lines, offline, cs?} after a successful save or download
  saveError: null, // {message}
  nameError: false,
  loadError: null, // {message, src}
  readyOpen: false,
  overrideOpen: false,
  overrideError: false,
  reason: "",
  expanded: {}, // path -> text changes shown
  detailsOpen: false,
  focusId: null,
  selChanged: false,
};

const $ = (id) => document.getElementById(id);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Tiny DOM helper: el("div", {class: "x"}, child, "text"). Text is always set as text. */
function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, "");
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid !== false && kid != null) node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return node;
}

function icon(name, cls = "") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", `i ${cls}`.trim());
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}
const STATUS_ICON = { blocked: "block", warn: "warn", clean: "ok" };

// ---- data helpers ----

const pages = () => state.bundle.report.pages;
const run = () => state.bundle.changeSet.run;
const decisionOf = (page) => state.decisions[page.path];
const readyCount = () => pages().filter((p) => p.status === "clean" && decisionOf(p)?.action !== "reject").length;

const infoCache = new Map();
function info(page) {
  let i = infoCache.get(page.path);
  if (!i) {
    const text = state.bundle.pageText?.[page.path];
    const ctx = { task: run().task, text };
    const { issues, notes } = pageIssues(page, ctx);
    i = { issues, notes, text, name: pageName(page.path, text?.title), reason: pageReason(page, ctx) };
    infoCache.set(page.path, i);
  }
  return i;
}

// ---- toast ----

let toastTimer;
function hideToast() {
  clearTimeout(toastTimer);
  $("toast").replaceChildren();
}
function showToast(message, actionLabel, onAction) {
  clearTimeout(toastTimer);
  const box = el("div", { class: "toast" }, el("span", {}, message));
  if (actionLabel) box.append(el("button", { type: "button", id: "toast-action", onclick: () => { hideToast(); onAction(); } }, actionLabel));
  $("toast").replaceChildren(box);
  toastTimer = setTimeout(hideToast, 8000);
}

// ---- actions ----

function changed() {
  state.saved = null; // any decision change after saving removes the banner
  state.overrideOpen = false;
  state.overrideError = false;
  state.reason = "";
}

function select(path, focusId) {
  state.selected = path;
  state.overrideOpen = false;
  state.overrideError = false;
  state.reason = "";
  state.selChanged = true;
  if (pages().find((p) => p.path === path)?.status === "clean") state.readyOpen = true;
  state.focusId = focusId ?? null;
  render();
}

function toggleApproveAll() {
  state.approveAllClean = !state.approveAllClean;
  state.saved = null;
  state.focusId = "approve-all";
  if (state.approveAllClean) {
    showToast(`${plural(readyCount(), "ready page")} approved.`, "Undo", () => {
      state.approveAllClean = false;
      state.saved = null;
      state.focusId = "approve-all";
      render();
    });
  } else hideToast();
  render();
}

/** Select the next blocked/warn page without a decision and focus its heading, or point at Save. */
function advance() {
  const next = ORDER.slice(0, 2).flatMap((s) => pages().filter((p) => p.status === s)).find((p) => !decisionOf(p));
  if (next) {
    select(next.path, "page-title");
    return;
  }
  state.focusId = "save-decisions";
  showToast("Every page that needed a decision has one. Save your review when you're ready.");
  render();
}

function decide(page, d) {
  state.decisions[page.path] = d;
  changed();
  advance();
}

function clearDecision(page) {
  delete state.decisions[page.path];
  changed();
  state.focusId = "page-title";
  render();
}

function reviewerOrError() {
  const by = state.reviewer.trim();
  if (!by) {
    state.nameError = true;
    state.focusId = "reviewer";
    render();
    return null;
  }
  state.nameError = false;
  return by;
}

function savedRecord(by, extra) {
  const plan = planPublish(state.bundle.report, state.decisions, { approveAllClean: state.approveAllClean });
  return { by, at: new Date(), lines: outcome(plan).saved, ...extra };
}

function exportDecisions() {
  const by = reviewerOrError();
  if (!by) return;
  const out = buildDecisions(state, by);
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(out, null, 2)}\n`], { type: "application/json" }));
  const a = el("a", { href: url, download: "decisions.json" });
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  state.saveError = null;
  state.saved = savedRecord(by, { offline: true });
  state.focusId = "save-decisions";
  render();
}

async function saveToDa() {
  const by = reviewerOrError();
  if (!by) return;
  state.saving = true;
  state.saved = null;
  state.saveError = null;
  render();
  try {
    await saveDecisions(state.da, buildDecisions(state, by));
    state.saved = savedRecord(by, { offline: false, cs: state.da.cs });
  } catch (err) {
    state.saveError = { message: err.message };
  }
  state.saving = false;
  state.focusId = "save-decisions";
  render();
}

// ---- header ----

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
function formatDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso ?? "") : dateFmt.format(d);
}

function renderVerdict() {
  const { report } = state.bundle;
  const s = summary(report.summary);
  const n = readyCount();
  const bar = el("div", { class: "bar", "aria-hidden": "true" },
    s.parts.filter((p) => p.n > 0).map((p) => el("i", { class: `bg-${p.key}`, style: `flex:${p.n}` })));
  const legend = el("div", { class: "legend" },
    s.parts.map((p) => el("span", {}, el("span", { class: `dot bg-${p.key}` }), el("b", {}, p.n), ` ${p.text}`)));
  let action;
  if (report.summary.clean === 0) action = el("span", { class: "muted" }, "No pages are ready to publish yet");
  else if (state.approveAllClean) {
    action = el("button", { type: "button", class: "btn done", id: "approve-all", "aria-pressed": "true", onclick: toggleApproveAll },
      icon("check", "sm"), `${plural(n, "ready page")} approved`);
  } else {
    action = el("button", { type: "button", class: "btn accent", id: "approve-all", disabled: n === 0, onclick: toggleApproveAll },
      `Approve ${plural(n, "ready page")}`);
  }
  return el("div", { class: "verdict" }, el("div", { class: "big" }, s.headline), el("div", {}, bar, legend), el("div", {}, action));
}

function renderTop() {
  const top = $("top");
  const h1 = el("h1", {}, "Review the agent's changes");
  if (!state.bundle) {
    top.replaceChildren(h1);
    return;
  }
  const r = run();
  const rows = [
    ["Agent", r.agent.name ?? r.agent.id],
    ["Model", r.model ?? "not recorded"],
    ["Allowed changes", r.allowedChanges?.length ? r.allowedChanges.join(", ") : "none"],
    ["Run", r.runId],
    ["Review ID", state.bundle.changeSet.id],
    ["Site", r.site ? `${r.site.org}/${r.site.site}` : "not recorded"],
  ];
  const details = el("details", { class: "meta", open: state.detailsOpen, ontoggle: (e) => { state.detailsOpen = e.target.open; } },
    el("summary", {}, "Details"),
    el("dl", {}, rows.flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v)])));
  top.replaceChildren(
    h1,
    el("div", { class: "task-row" },
      el("p", { class: "task" }, el("b", {}, r.agent.name ?? r.agent.id), " was asked to ", el("q", {}, r.task), ` · ${formatDate(r.startedAt)}`),
      details),
    state.view === "review" ? renderVerdict() : "",
  );
}

// ---- page list ----

function pillFor(page) {
  const label = decisionLabel(decisionOf(page), { approvedAll: page.status === "clean" && state.approveAllClean });
  return label ? el("span", { class: "pill gray" }, label) : "";
}

function renderRow(page) {
  const i = info(page);
  const idx = pages().indexOf(page);
  return el("button", {
    type: "button", class: "row", id: `row-${idx}`,
    "aria-current": state.selected === page.path ? "page" : false,
    onclick: () => select(page.path, `row-${idx}`),
  }, el("span", { class: "t" }, i.name), pillFor(page), el("span", { class: "why" }, i.reason));
}

function renderList() {
  const nav = el("nav", { class: "list", "aria-label": "Pages", onkeydown: listKeys });
  for (const status of ORDER) {
    const group = pages().filter((p) => p.status === status);
    if (!group.length) continue;
    const decided = group.filter((p) => decisionOf(p) || (status === "clean" && state.approveAllClean)).length;
    const sub = decided ? `${group.length} · ${decided} decided` : `${group.length} · ${STATUS[status].hint}`;
    const box = el("div", { class: "group" },
      el("h2", {}, icon(STATUS_ICON[status], `i-${status}`), STATUS[status].label, el("small", {}, sub)));
    if (status === "clean") {
      const rows = el("div", { id: "ready-list" }, state.readyOpen ? group.map(renderRow) : []);
      box.append(
        el("button", {
          type: "button", class: "btn quiet toggle-ready", id: "ready-toggle", "aria-expanded": String(state.readyOpen), "aria-controls": "ready-list",
          onclick: () => { state.readyOpen = !state.readyOpen; state.focusId = "ready-toggle"; render(); },
        }, state.readyOpen ? "Hide pages" : `Show ${group.length} pages`),
        rows);
    } else box.append(...group.map(renderRow));
    nav.append(box);
  }
  return nav;
}

function listKeys(e) {
  if (!e.target.classList?.contains("row")) return;
  const rows = [...e.currentTarget.querySelectorAll(".row")];
  const at = rows.indexOf(e.target);
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[e.key];
  if (to == null) return;
  e.preventDefault();
  rows[Math.min(Math.max(to, 0), rows.length - 1)]?.focus();
}

// ---- page detail ----

const diffNodes = (before, after) =>
  wordDiff(before, after).flatMap((p, k) => [k ? " " : "", p.op === "del" ? el("del", {}, p.text) : p.op === "ins" ? el("ins", {}, p.text) : p.text]);
const marked = (text, needle, cls) => splitMark(text, needle).map((p) => (p.mark ? el("mark", { class: cls }, p.text) : p.text));

function beforeAfter(issue) {
  const b = issue.before || null;
  const a = issue.after || null;
  const rows = [];
  if (issue.diff && b && a) rows.push(["Change", diffNodes(b, a), ""]);
  else {
    if (b) rows.push(["Before", marked(b, issue.mark?.before, "old"), "before"]);
    if (a) rows.push(["After", marked(a, issue.mark?.after, "new"), ""]);
  }
  if (!rows.length) return null;
  return el("dl", { class: "ba" }, rows.flatMap(([k, v, cls]) => [el("dt", {}, k), el("dd", { class: cls }, v)]));
}

function renderIssue(issue) {
  const sec = el("section", { class: `issue${issue.severity === "warn" ? " warn" : ""}` }, el("h3", {}, issue.headline));
  if (issue.why) sec.append(el("p", {}, issue.why));
  const box = beforeAfter(issue);
  if (box) sec.append(box);
  if (issue.fix || issue.link) {
    sec.append(el("p", {},
      issue.fix ? [el("span", { class: "fix" }, "What you can do:"), ` ${issue.fix}`] : "",
      issue.link ? [issue.fix ? " " : "", el("a", { href: issue.link, target: "_blank", rel: "noopener" }, "How to fix this",
        el("span", { class: "visually-hidden" }, " (opens in a new tab)"))] : ""));
  }
  sec.append(el("details", {}, el("summary", {}, "Technical details"),
    (issue.tech ?? []).map((t) => el("div", { class: "tech" }, el("b", {}, t.rule ? `${t.check} · ${t.rule}` : t.check), el("div", {}, t.message)))));
  return sec;
}

function extLink(href, label) {
  return el("a", { class: "btn quiet", href, target: "_blank", rel: "noopener" }, label,
    el("span", { class: "visually-hidden" }, " (opens in a new tab)"), icon("external", "sm"));
}

function decisionArea(page) {
  const d = decisionOf(page);
  const area = el("div", {});
  if (d || (page.status === "clean" && state.approveAllClean)) {
    let text;
    if (d?.action === "reject") text = "You rejected this change. The page won't be published.";
    else if (d?.override) text = `This page will publish anyway. Reason: ${d.reason ?? ""}`;
    else if (d) text = "You approved this page.";
    else text = "Approved with the other ready pages.";
    const kids = [el("p", { class: "decided" }, text)];
    const buttons = [];
    if (d) buttons.push(el("button", { type: "button", class: "btn quiet", id: "change-decision", onclick: () => clearDecision(page) }, "Change decision"));
    else buttons.push(el("button", { type: "button", class: "btn outline", id: "reject-page", onclick: () => decide(page, { action: "reject" }) }, "Reject change"));
    area.append(...kids, el("div", { class: "decide" }, buttons));
    return area;
  }
  if (page.status !== "blocked") {
    area.append(el("div", { class: "decide" },
      el("button", { type: "button", class: "btn accent", id: "approve-page", onclick: () => decide(page, { action: "approve" }) }, "Approve page"),
      el("button", { type: "button", class: "btn outline", id: "reject-page", onclick: () => decide(page, { action: "reject" }) }, "Reject change")));
    return area;
  }
  area.append(el("div", { class: "decide" },
    el("button", { type: "button", class: "btn accent", id: "reject-page", onclick: () => decide(page, { action: "reject" }) }, "Reject change"),
    el("button", {
      type: "button", class: "btn outline", id: "override-toggle", "aria-expanded": String(state.overrideOpen), "aria-controls": "override-form",
      onclick: () => {
        state.overrideOpen = !state.overrideOpen;
        state.overrideError = false;
        state.focusId = state.overrideOpen ? "override-reason" : "override-toggle";
        render();
      },
    }, "Publish anyway…")));
  if (state.overrideOpen) {
    const err = state.overrideError;
    const ta = el("textarea", {
      id: "override-reason", rows: "3", "aria-describedby": err ? "override-help override-error" : "override-help", "aria-invalid": err ? "true" : false,
      oninput: (e) => {
        state.reason = e.target.value;
        if (state.overrideError && state.reason.trim()) {
          state.overrideError = false;
          $("override-error")?.remove();
          e.target.removeAttribute("aria-invalid");
          e.target.setAttribute("aria-describedby", "override-help");
        }
      },
    });
    ta.value = state.reason;
    area.append(el("div", { class: "override", id: "override-form" },
      el("label", { for: "override-reason" }, "Why should this page go live anyway?"),
      ta,
      el("p", { class: "help", id: "override-help" }, "Required. Your name and this reason are saved with the decision."),
      err ? el("p", { class: "field-error", id: "override-error", role: "alert" }, "Enter a reason to publish anyway.") : "",
      el("div", { class: "decide" },
        el("button", {
          type: "button", class: "btn negative", id: "override-submit",
          onclick: () => {
            const reason = state.reason.trim();
            if (!reason) {
              state.overrideError = true;
              state.focusId = "override-reason";
              render();
              return;
            }
            decide(page, { action: "approve", override: true, reason });
          },
        }, "Publish anyway"),
        el("button", {
          type: "button", class: "btn quiet", id: "override-cancel",
          onclick: () => { state.overrideOpen = false; state.overrideError = false; state.focusId = "override-toggle"; render(); },
        }, "Cancel"))));
  }
  return area;
}

const STATUS_LINE = {
  blocked: "Reject the change, or publish anyway with a reason.",
  warn: "Check the change below, then approve or reject the page.",
  clean: "This page passed every check.",
};

function renderPageCard(page) {
  const i = info(page);
  const r = run();
  const section = sectionName(page.path);
  const head = el("div", { class: "dhead" },
    el("div", {}, el("h2", { id: "page-title", tabindex: "-1" }, i.name),
      el("p", { class: "path" }, section ? `${section} · ${page.path}` : page.path)));
  if (r.site?.source === "da") {
    const { org, site, ref } = r.site;
    head.append(el("div", { class: "links" },
      extLink(`https://da.live/edit#/${org}/${site}${page.path}`, "Open in editor"),
      extLink(`https://${ref}--${site}--${org}.aem.page${page.path}`, "Preview")));
  }
  return el("article", { class: "card" },
    head,
    el("p", { class: "status" }, el("span", { class: `pill ${PILL[page.status]}` }, STATUS[page.status].label), STATUS_LINE[page.status]),
    i.issues.map(renderIssue),
    decisionArea(page));
}

const ROW_LABEL = { reworded: "Reworded", added: "Added", removed: "Removed" };

function renderChanges(page, idx) {
  const text = info(page).text;
  if (!text || !Array.isArray(text.before) || !Array.isArray(text.after)) return "";
  const rows = alignSegments(text.before, text.after).filter((s) => s.kind !== "same");
  if (!rows.length) return "";
  const open = Boolean(state.expanded[page.path]);
  const card = el("article", { class: "card changes-card" },
    el("div", { class: "changes-head" },
      el("b", {}, `${plural(rows.length, "text change")} on this page`),
      el("button", {
        type: "button", class: "btn secondary", id: `show-all-${idx}`, "aria-expanded": String(open), "aria-controls": `changes-${idx}`,
        onclick: () => { state.expanded[page.path] = !open; state.focusId = `show-all-${idx}`; render(); },
      }, open ? "Hide changes" : "Show all changes")));
  const body = el("div", { id: `changes-${idx}` });
  if (open) {
    body.append(el("dl", { class: "ba wide" }, rows.flatMap((row) => {
      let label = ROW_LABEL[row.kind];
      let content;
      if (row.kind === "edited") { label = row.heading ? "Heading" : "Text"; content = diffNodes(row.before, row.after); }
      else if (row.kind === "reworded") content = [el("span", { class: "before" }, row.before), el("br"), row.after];
      else if (row.kind === "added") content = el("ins", {}, row.after);
      else content = el("del", {}, row.before);
      return [el("dt", {}, label), el("dd", {}, content)];
    })));
  }
  card.append(body);
  return card;
}

function renderNotes(page) {
  const { notes } = info(page);
  const parts = [];
  const list = (title, items) => el("div", { class: "note" }, icon("info"), el("div", {}, title, el("ul", {}, items.map((t) => el("li", {}, t)))));
  if (notes.preExisting.length) parts.push(list("Already on the live page, not caused by this change:", notes.preExisting));
  if (notes.allowed.length) parts.push(list("Changed as the task allowed:", notes.allowed));
  if (notes.other.length) {
    parts.push(el("details", {}, el("summary", {}, `Other notes (${notes.other.length})`), el("ul", {}, notes.other.map((t) => el("li", {}, t)))));
  }
  return parts.length ? el("article", { class: "card notes-card" }, parts) : "";
}

function renderDetail() {
  const page = pages().find((p) => p.path === state.selected);
  const main = el("main", { class: "detail", "aria-labelledby": "page-title" });
  if (!page) {
    main.append(el("p", { class: "muted", id: "page-title" }, "Select a page to see its changes."));
    return main;
  }
  main.append(renderPageCard(page), renderChanges(page, pages().indexOf(page)), renderNotes(page));
  return main;
}

// ---- banners, footer, states ----

function renderBanners() {
  const out = [];
  if (!state.da && !params.get("src")) {
    out.push(el("aside", { class: "infobar", "aria-label": "Sample data" }, icon("info"), "You're looking at sample data. Open this panel from da.live to review a real run."));
  }
  if (state.saveError) {
    out.push(el("div", { class: "banner error", role: "alert", id: "save-error" },
      el("h2", {}, "Your review wasn't saved"),
      el("p", {}, saveErrorText(state.saveError.message)),
      el("details", {}, el("summary", {}, "Technical details"), el("div", { class: "tech" }, state.saveError.message)),
      el("div", { class: "actions" }, el("button", { type: "button", class: "btn quiet", id: "dismiss-error", onclick: () => { state.saveError = null; state.focusId = "save-decisions"; render(); } }, "Dismiss"))));
  }
  const s = state.saved;
  if (s) {
    const time = s.at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    const tech = s.offline
      ? [el("p", {}, "Publish with: ", el("code", {}, "content-ci publish --bundle <bundle> --decisions decisions.json"))]
      : [el("p", {}, "Publish with: ", el("code", {}, publishCommand(s.cs))),
        el("p", {}, "Decisions file: ", el("code", {}, `/.content-ci/decisions/${s.cs}.json`))];
    out.push(el("div", { class: "banner", role: "status", id: "saved" },
      el("h2", {}, s.offline ? "Review file downloaded" : "Review saved"),
      el("ul", {}, s.lines.map((l) => el("li", {}, l))),
      // In da.live the reviewer is the signed-in user, recorded as an IMS id that means nothing to an author.
      el("p", { class: "by" }, `Saved by ${state.da ? "you" : maskEmail(s.by)} · ${time}`),
      el("details", {}, el("summary", {}, "Technical details"), tech),
      el("div", { class: "actions" }, el("button", { type: "button", class: "btn quiet", id: "dismiss-saved", onclick: () => { state.saved = null; state.focusId = "save-decisions"; render(); } }, "Dismiss"))));
  }
  return out;
}

function renderFoot() {
  const foot = $("foot");
  if (state.view !== "review") {
    foot.hidden = true;
    foot.replaceChildren();
    return;
  }
  foot.hidden = false;
  const plan = planPublish(state.bundle.report, state.decisions, { approveAllClean: state.approveAllClean });
  const counts = outcome(plan).counts;
  const identified = Boolean(state.da && state.da.identified);
  const save = el("div", { class: "save" });
  if (!identified) {
    const input = el("input", {
      type: "text", id: "reviewer", autocomplete: "name",
      "aria-describedby": state.nameError ? "reviewer-error" : false, "aria-invalid": state.nameError ? "true" : false,
      oninput: (e) => {
        state.reviewer = e.target.value;
        if (state.nameError && state.reviewer.trim()) {
          state.nameError = false;
          $("reviewer-error")?.remove();
          e.target.removeAttribute("aria-invalid");
          e.target.removeAttribute("aria-describedby");
        }
      },
    });
    input.value = state.reviewer;
    save.append(el("div", { class: "field" },
      el("div", { class: "row1" }, el("label", { for: "reviewer" }, "Your name"), input),
      state.nameError ? el("p", { class: "field-error", id: "reviewer-error", role: "alert" }, "Enter your name before saving.") : ""));
  }
  save.append(state.da
    ? el("button", { type: "button", class: "btn accent", id: "save-decisions", disabled: state.saving, onclick: saveToDa }, state.saving ? "Saving…" : "Save review")
    : el("button", { type: "button", class: "btn accent", id: "save-decisions", onclick: exportDecisions }, "Download review file"));
  foot.replaceChildren(
    el("div", { class: "next" }, el("span", { class: "h" }, "What happens next"),
      counts.map((c) => el("span", {}, el("b", {}, c.n), ` ${c.text}`))),
    save);
}

function stateCard(iconName, tone, title, text, ...extra) {
  return el("main", { class: "center" }, el("div", { class: "state" },
    icon(iconName, `xl i-${tone}`), el("h2", {}, title), el("p", {}, text), ...extra));
}

function renderApp() {
  const app = $("app");
  if (state.view === "loading") {
    app.replaceChildren(el("main", { class: "center", "aria-busy": "true" }, el("p", {}, "Opening the review…")));
  } else if (state.view === "error") {
    const { message, src } = state.loadError;
    app.replaceChildren(stateCard("warn", "blocked", "This review couldn't be opened", loadErrorText(message),
      el("button", { type: "button", class: "btn accent", id: "retry", onclick: load }, "Try again"),
      el("details", {}, el("summary", {}, "Technical details"), el("div", { class: "tech" }, `Could not load ${src}: ${message}`))));
  } else if (state.view === "empty") {
    app.replaceChildren(...renderBanners(), stateCard("ok", "clean", "Nothing to review",
      "The agent did not change any pages in this run, so there is nothing to approve."));
  } else {
    app.replaceChildren(...renderBanners(), el("div", { class: "panes" }, renderList(), renderDetail()));
  }
}

function render() {
  const active = document.activeElement;
  const focusId = state.focusId ?? (active && active !== document.body ? active.id : "");
  state.focusId = null;
  const list = document.querySelector(".list");
  const detail = document.querySelector(".detail");
  const keep = { list: list?.scrollTop ?? 0, detail: detail?.scrollTop ?? 0, page: window.scrollY };
  renderTop();
  renderApp();
  renderFoot();
  const list2 = document.querySelector(".list");
  const detail2 = document.querySelector(".detail");
  if (list2) list2.scrollTop = keep.list;
  if (detail2) detail2.scrollTop = state.selChanged ? 0 : keep.detail;
  if (!list2) window.scrollTo(0, keep.page);
  if (state.selChanged) {
    document.querySelector('.row[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
    state.selChanged = false;
  }
  if (focusId) {
    const target = $(focusId);
    if (target && !target.disabled) target.focus();
  }
}

// ---- load ----

async function load() {
  state.view = "loading";
  state.bundle = null;
  state.da = null;
  state.loadError = null;
  state.decisions = {};
  state.approveAllClean = false;
  state.saved = null;
  state.saveError = null;
  infoCache.clear();
  hideToast();
  render();
  const da = await detectDaMode({ search: location.search });
  let note = "";
  let src = params.get("src") ?? "./sample/review.json";
  try {
    if (da) {
      state.da = da;
      const who = reviewerFromSdk(da);
      if (who) { state.reviewer = who; da.identified = true; }
      state.bundle = await fetchBundle(da);
      src = `/.content-ci/reviews/${da.cs}.json`;
      // Reopening a saved review shows its decisions, so saving again does not silently drop them.
      try {
        const prev = await fetchDecisions(da);
        if (prev) {
          state.decisions = prev.decisions;
          state.approveAllClean = prev.approveAllClean;
          note = "Your saved decisions are back. Change any of them and save again.";
        }
      } catch {
        note = "Your earlier decisions couldn't be loaded. Decisions you save now replace them.";
      }
    } else {
      if (params.get("state") === "error") throw new Error("HTTP 404 reading /.content-ci/reviews/cs-example.json");
      const res = await fetch(src);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.bundle = await res.json();
      if (params.get("state") === "empty") {
        state.bundle.report = { ...state.bundle.report, pages: [], summary: { pages: 0, clean: 0, warn: 0, blocked: 0 } };
      }
    }
    const all = pages();
    if (!all.length) state.view = "empty";
    else {
      state.view = "review";
      const first = ORDER.flatMap((s) => all.filter((p) => p.status === s))[0] ?? all[0];
      state.selected = first.path;
      state.readyOpen = first.status === "clean";
    }
  } catch (err) {
    state.bundle = null;
    state.view = "error";
    state.loadError = { message: err.message, src };
  }
  render();
  if (note && state.view === "review") showToast(note);
}

load();
