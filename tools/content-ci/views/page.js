import { clearDecision, decide, goOverview, pushRoute, reviewId, select } from "../actions.js";
import { KEYS_LEGEND } from "../keys.js";
import { neighbours } from "../router.js";
import { $, el, icon, plural } from "../dom.js";
import { PILL, decisionOf, formatDate, hooks, info, pages, run, state } from "../state.js";
import { renderShots, shotInfo, zoomIssue } from "./shots.js";
import { AREAS, STATUS, areaOf, areas, decisionLabel, historyEntry, sectionName, summary } from "../copy.js";
import { pageEvents } from "../reviews.js";
import { alignSegments, splitMark, wordDiff } from "../diff.js";
import { aboutTheWords } from "../shots.js";

export const diffNodes = (before, after) =>
  wordDiff(before, after).flatMap((p, k) => [k ? " " : "", p.op === "del" ? el("del", {}, p.text) : p.op === "ins" ? el("ins", {}, p.text) : p.text]);
export const marked = (text, needle, cls) => splitMark(text, needle).map((p) => (p.mark ? el("mark", { class: cls }, p.text) : p.text));

export function beforeAfter(issue) {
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

export function renderIssue(issue, n, page, hasShots) {
  const badge = n && el("span", { class: `num ${issue.severity}` }, el("span", { class: "visually-hidden" }, "Problem "), String(n));
  const sec = el("section", { class: `issue${issue.severity === "warn" ? " warn" : ""}` },
    el("h2", { class: n ? "numbered" : false }, badge, n ? el("span", {}, issue.headline) : issue.headline));
  if (issue.why) sec.append(el("p", {}, issue.why));
  const box = beforeAfter(issue);
  if (box) sec.append(box);
  if (issue.fix || issue.link) {
    sec.append(el("p", {},
      issue.fix ? [el("span", { class: "fix" }, "What you can do:"), ` ${issue.fix}`] : "",
      issue.link ? [issue.fix ? " " : "", el("a", { href: issue.link, target: "_blank", rel: "noopener" }, "How to fix this",
        el("span", { class: "visually-hidden" }, " (opens in a new tab)"))] : ""));
  }
  if (n) {
    const on = state.zoom?.path === page.path && state.zoom.n === n;
    sec.append(el("p", {}, el("button", {
      type: "button", class: "btn quiet", id: `zoom-${n}`, "aria-pressed": String(on), onclick: () => { if (state.route.tab !== "looks") setTab(page, "looks"); zoomIssue(page, n); },
    }, "Show on page", el("span", { class: "visually-hidden" }, ` (problem ${n})`))));
  } else if (hasShots && aboutTheWords(issue)) {
    sec.append(el("p", { class: "muted" }, "This one is about the words, so it isn't marked on the screenshot."));
  }
  sec.append(el("details", {}, el("summary", {}, "Technical details"),
    (issue.tech ?? []).map((t) => el("div", { class: "tech" }, el("b", {}, t.rule ? `${t.check} · ${t.rule}` : t.check), el("div", {}, t.message)))));
  return sec;
}

export function extLink(href, label) {
  return el("a", { class: "btn quiet", href, target: "_blank", rel: "noopener" }, label,
    el("span", { class: "visually-hidden" }, " (opens in a new tab)"), icon("external", "sm"));
}

export function decisionArea(page) {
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
        hooks.render();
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
              hooks.render();
              return;
            }
            decide(page, { action: "approve", override: true, reason });
          },
        }, "Publish anyway"),
        el("button", {
          type: "button", class: "btn quiet", id: "override-cancel",
          onclick: () => { state.overrideOpen = false; state.overrideError = false; state.focusId = "override-toggle"; hooks.render(); },
        }, "Cancel"))));
  }
  return area;
}

export const STATUS_LINE = {
  blocked: "Reject the change, or publish anyway with a reason.",
  warn: "Check the change below, then approve or reject the page.",
  clean: "This page passed every check.",
};

export const ROW_LABEL = { reworded: "Reworded", added: "Added", removed: "Removed" };

export function renderChanges(page, idx) {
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
        onclick: () => { state.expanded[page.path] = !open; state.focusId = `show-all-${idx}`; hooks.render(); },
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

export function renderNotes(page) {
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

/** Back to the overview, and the previous and next page in review order (blocked first). */
export function renderPager(page) {
  const { index, total, prev, next } = neighbours(pages(), page.path);
  const go = (p, id) => el("button", { type: "button", class: "btn quiet", id, onclick: () => select(p.path, id) }, id === "pager-prev" ? `← ${info(p).name}` : `${info(p).name} →`);
  return el("nav", { class: "pager", "aria-label": "Pages in this review" },
    el("button", { type: "button", class: "btn quiet", id: "pager-all", onclick: goOverview }, `All ${total} pages`),
    el("span", { class: "muted pos" }, `${STATUS[page.status].label} · page ${index + 1} of ${total}`),
    prev ? go(prev, "pager-prev") : "",
    next ? go(next, "pager-next") : "",
    el("p", { class: "muted keys" }, KEYS_LEGEND));
}

const TABS = [["summary", "Summary"], ["text", "Text changes"], ["looks", "How it looks"], ["tech", "Technical details"], ["history", "History"]];
const activeTab = () => (TABS.some(([id]) => id === state.route.tab) ? state.route.tab : "summary");

function setTab(page, tab, focusId) {
  pushRoute({ view: "page", cs: reviewId(), path: page.path, ...(tab === "summary" ? {} : { tab }) });
  state.focusId = focusId ?? null;
  hooks.render();
}

const RESULT = { block: "Blocked", warn: "Needs a look", info: "Noted" };
const RESULT_ICON = { block: "block", warn: "warn", info: "info" };

function pageHead(page) {
  const i = info(page);
  const r = run();
  const section = sectionName(page.path);
  const head = el("div", { class: "dhead" },
    el("div", {}, el("h1", { id: "page-title", tabindex: "-1" }, i.name), el("p", { class: "path" }, section ? `${section} · ${page.path}` : page.path)));
  if (r.site?.source === "da") {
    const { org, site, ref } = r.site;
    head.append(el("div", { class: "links" },
      extLink(`https://da.live/edit#/${org}/${site}${page.path}`, "Open in editor"),
      extLink(`https://${ref}--${site}--${org}.aem.page${page.path}`, "Preview"),
      extLink(`https://main--${site}--${org}.aem.live${page.path}`, "Live page")));
  }
  return [head, el("p", { class: "status" }, el("span", { class: `pill ${PILL[page.status]}` }, STATUS[page.status].label), STATUS_LINE[page.status])];
}

function summaryTab(page, sh) {
  const i = info(page);
  const chips = areas(page);
  return [
    chips.length ? el("ul", { class: "chips", "aria-label": "What was found" }, chips.map((c) => el("li", { class: `chip-r ${c.state}` }, icon(RESULT_ICON[c.state], `i-${c.state === "block" ? "blocked" : c.state === "warn" ? "warn" : "info"}`), `${c.label}: ${RESULT[c.state].toLowerCase()}`))) : "",
    ...i.issues.map((issue, k) => renderIssue(issue, sh.nums[k], page, sh.widths.length > 0)),
    renderNotes(page),
  ];
}

function techTab(page) {
  const r = run();
  const rows = page.findings ?? [];
  const raw = () => {
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(rows, null, 2)}\n`], { type: "application/json" }));
    const a = el("a", { href: url, download: `${page.path.replace(/\W+/g, "-").replace(/^-|-$/g, "") || "page"}-results.json` });
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };
  return el("article", { class: "card" },
    el("h2", {}, "What was tested on this page, with the rule names your developers use"),
    rows.length
      ? el("table", { class: "techtable" },
        el("thead", {}, el("tr", {}, ["Test", "Result", "Rule", "Detail"].map((h) => el("th", { scope: "col" }, h)))),
        el("tbody", {}, rows.map((f) => el("tr", {},
          el("td", {}, AREAS[areaOf(f)]), el("td", {}, RESULT[f.severity] ?? f.severity),
          el("td", {}, el("code", {}, [f.check, f.ruleId ?? f.claimType].filter(Boolean).join(" · "))), el("td", {}, f.message)))))
      : el("p", { class: "muted" }, "Nothing was found on this page."),
    el("button", { type: "button", class: "btn secondary", id: "raw-json", onclick: raw }, "Download raw results (JSON)"),
    el("dl", { class: "runmeta" }, [["Model", r.model ?? "not recorded"], ["Run", r.runId], ["Review ID", state.bundle.changeSet.id], ["Site", r.site ? `${r.site.org}/${r.site.site}` : "not recorded"]].flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v)])));
}

function historyTab(page) {
  const r = run();
  const found = (page.findings ?? []).filter((f) => f.severity !== "info").length;
  const d = decisionOf(page);
  const label = decisionLabel(d, { approvedAll: page.status === "clean" && state.approveAllClean });
  const items = [
    [formatDate(r.startedAt), `${r.agent.name ?? r.agent.id} edited the page`, `Asked to \u201c${r.task}\u201d.`],
    [formatDate(state.bundle.report.generatedAt), "Tested", found ? `${plural(found, "problem")} found. Publishing is held until someone decides.` : "No problems found."],
    ...pageEvents(state.published, page.path).map((e) => [formatDate(e.at), ...historyEntry(e)]),
    ["Now", label ? `${label}${state.saved ? "" : " (not saved yet)"}` : "Waiting for your decision", ""],
  ];
  return el("ol", { class: "history" }, items.map(([t, h, p]) => el("li", {}, el("time", {}, t), el("b", {}, h), p ? el("span", {}, p) : "")));
}

export function renderPageScreen() {
  const page = pages().find((p) => p.path === state.selected);
  const main = el("main", { class: "pagev", "aria-labelledby": "page-title" });
  if (!page) {
    main.append(el("p", { class: "muted", id: "page-title" }, "That page isn't in this review."), el("button", { type: "button", class: "btn quiet", onclick: goOverview }, "Back to all pages"));
    return main;
  }
  const sh = shotInfo(page);
  const tab = activeTab();
  const problems = info(page).issues.filter((x) => x.severity === "warn" || x.severity === "block").length;
  const tabs = el("div", { class: "tabs", role: "tablist", "aria-label": "About this page", onkeydown: (e) => {
    const at = TABS.findIndex(([id]) => id === tab);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (to == null) return;
    e.preventDefault();
    const [id] = TABS[(to + TABS.length) % TABS.length];
    setTab(page, id, `tab-${id}`);
  } },
  TABS.map(([id, label]) => el("button", {
    type: "button", role: "tab", id: `tab-${id}`, "aria-selected": String(tab === id), "aria-controls": "tabpanel", tabindex: tab === id ? "0" : "-1",
    onclick: () => setTab(page, id, `tab-${id}`),
  }, id === "summary" && problems ? `${label} · ${plural(problems, "problem")}` : label)));
  const body = tab === "summary" ? summaryTab(page, sh)
    : tab === "text" ? (renderChanges(page, pages().indexOf(page)) || el("p", { class: "muted" }, "There are no text changes to show for this page."))
      : tab === "looks" ? (sh.widths.length ? renderShots(page, sh) : el("p", { class: "muted" }, "No screenshots were taken for this page."))
        : tab === "tech" ? techTab(page) : historyTab(page);
  main.append(
    renderPager(page),
    ...pageHead(page),
    el("div", { class: `pv-grid${tab === "looks" ? " wide" : ""}` },
      el("div", { class: "pv-main" }, tabs, el("div", { id: "tabpanel", role: "tabpanel", "aria-labelledby": `tab-${tab}`, tabindex: "0" }, body)),
      el("aside", { class: "pv-decide", "aria-label": "Your decision" }, decisionArea(page))));
  return main;
}
