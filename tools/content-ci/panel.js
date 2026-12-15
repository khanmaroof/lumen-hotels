import { planPublish } from "./plan.js";
import { buildDecisions, detectDaMode, fetchBundle, publishCommand, reviewerFromSdk, saveDecisions } from "./mode.js";

const ORDER = ["blocked", "warn", "clean"];
const LABEL = { blocked: "BLOCKED", warn: "WARN", clean: "CLEAN" };

const state = {
  bundle: null,
  decisions: {}, // path -> {action, override?, reason?}
  approveAllClean: false,
  selected: null,
  reviewer: "",
  error: "",
  da: null, // {cs, org, repo, token, context} when running as a da.live app
  saved: "", // after a DA save: the publish command to run
  saving: false,
};

/** Tiny DOM helper: el("div", {class: "x"}, child, "text"). Text is always set as text. */
function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, "");
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const kid of kids.flat()) node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return node;
}

const badge = (status) => el("span", { class: `badge s-${status}` }, LABEL[status]);
const counted = (page) => page.findings.filter((f) => f.severity !== "info");
const notes = (page) => page.findings.filter((f) => f.severity === "info");

function decisionLabel(path) {
  const d = state.decisions[path];
  if (!d) return "";
  if (d.action === "reject") return "Rejected";
  return d.override ? "Approved (override)" : "Approved";
}

function setDecision(path, d) {
  if (d) state.decisions[path] = d;
  else delete state.decisions[path];
  render();
}

function renderHeader() {
  const { report, changeSet } = state.bundle;
  const run = changeSet.run;
  document.getElementById("cs-id").textContent = changeSet.id;
  const meta = el("dl", { class: "meta" });
  const rows = [
    ["Agent", run.agent.name ?? run.agent.id],
    ["Task", run.task],
    ["Model", run.model ?? "-"],
    ["Allowed changes", run.allowedChanges.length ? run.allowedChanges.join(", ") : "none"],
    ["Started at", run.startedAt],
  ];
  for (const [k, v] of rows) meta.append(el("dt", {}, k), el("dd", {}, v));
  document.getElementById("meta").replaceChildren(meta);
  const s = report.summary;
  document.getElementById("chips").replaceChildren(
    el("span", { class: "chip" }, `${s.pages} pages`),
    el("span", { class: "chip s-clean" }, `${s.clean} clean`),
    el("span", { class: "chip s-warn" }, `${s.warn} warn`),
    el("span", { class: "chip s-blocked" }, `${s.blocked} blocked`),
  );
}

function renderList() {
  const { pages } = state.bundle.report;
  const box = el("div", { class: "card pages" });
  const cleanOpen = pages.filter((p) => p.status === "clean" && state.decisions[p.path]?.action !== "reject").length;
  box.append(
    el("div", { class: "actions" },
      el("button", {
        class: "primary",
        disabled: cleanOpen === 0 && !state.approveAllClean,
        onclick: () => { state.approveAllClean = !state.approveAllClean; render(); },
      }, state.approveAllClean ? "Undo approve all clean" : `Approve all clean (${cleanOpen})`),
    ),
  );
  for (const status of ORDER) {
    const group = pages.filter((p) => p.status === status);
    if (!group.length) continue;
    const list = el("ul", { "aria-label": `${LABEL[status]} pages` });
    for (const p of group) {
      const n = counted(p).length;
      const dec = decisionLabel(p.path) || (status === "clean" && state.approveAllClean ? "Approved (all clean)" : "");
      list.append(el("li", {},
        el("button", {
          class: "row",
          "aria-current": state.selected === p.path ? "true" : "false",
          onclick: () => { state.selected = p.path; render(); },
        },
          el("span", { class: "path" }, p.path),
          el("span", { class: "meta" }, badge(status), ` ${n} finding${n === 1 ? "" : "s"}${dec ? ` · ${dec}` : ""}`),
        )));
    }
    box.append(el("h2", {}, `${LABEL[status]} (${group.length})`), list);
  }
  return box;
}

function renderFinding(f) {
  const d = f.details ?? {};
  const head = f.claimType
    ? el("strong", {}, `${f.claimType}${d.blockName ? ` in ${d.blockName}` : ""}`)
    : el("strong", {}, f.ruleId ?? f.check);
  const kids = [
    el("span", { class: `badge s-${f.severity === "block" ? "blocked" : f.severity === "warn" ? "warn" : "clean"}` },
      f.severity.toUpperCase()),
    " ", head,
  ];
  if (!f.claimType && f.ruleId) kids.push(el("code", {}, f.ruleId));
  const node = el("li", { class: `finding f-${f.severity}` }, ...kids, el("div", {}, f.message));
  if (f.claimType && (d.beforeText != null || d.afterText != null)) {
    node.append(el("div", { class: "diff" },
      d.beforeText != null ? el("del", {}, String(d.beforeText)) : "",
      " -> ",
      d.afterText != null ? el("ins", {}, String(d.afterText)) : el("em", {}, "(removed)"),
    ));
  }
  return node;
}

function renderDetail() {
  const page = state.bundle.report.pages.find((p) => p.path === state.selected);
  const box = el("section", { class: "card", "aria-label": "Page detail" });
  if (!page) {
    box.append(el("p", { class: "muted" }, "Select a page to see its findings."));
    return box;
  }
  const dec = state.decisions[page.path];
  box.append(el("h3", {}, page.path), el("p", {}, badge(page.status), dec ? ` ${decisionLabel(page.path)}` : ""));
  const flagged = counted(page);
  box.append(flagged.length
    ? el("ul", {}, flagged.map(renderFinding))
    : el("p", { class: "muted" }, "No block or warn findings."));
  const info = notes(page);
  if (info.length) box.append(el("details", {}, el("summary", {}, `notes (${info.length})`), el("ul", {}, info.map(renderFinding))));

  const actions = el("div", { class: "actions" });
  if (page.status === "blocked") {
    const reason = el("input", { type: "text", id: "override-reason", size: "40", "aria-label": "Override reason" });
    const btn = el("button", {
      class: "danger", disabled: true,
      onclick: () => setDecision(page.path, { action: "approve", override: true, reason: reason.value.trim() }),
    }, "Override and approve");
    reason.value = dec?.reason ?? "";
    reason.addEventListener("input", () => { btn.disabled = reason.value.trim() === ""; });
    btn.disabled = reason.value.trim() === "";
    actions.append(el("label", { for: "override-reason" }, "Reason (required): "), reason, btn);
  } else {
    actions.append(el("button", { class: "primary", onclick: () => setDecision(page.path, { action: "approve" }) }, "Approve"));
  }
  actions.append(el("button", { class: "danger", onclick: () => setDecision(page.path, { action: "reject" }) }, "Reject"));
  if (dec) actions.append(el("button", { onclick: () => setDecision(page.path, null) }, "Clear decision"));
  box.append(actions);
  return box;
}

function renderPlan() {
  const plan = planPublish(state.bundle.report, state.decisions, { approveAllClean: state.approveAllClean });
  const list = (items) => el("ul", {}, items.length ? items : el("li", { class: "muted" }, "none"));
  return el("section", { class: "card plan", "aria-label": "Publish plan" },
    el("h3", {}, "Publish plan"),
    el("h2", {}, `Publish (${plan.publish.length})`), list(plan.publish.map((p) => el("li", {}, p))),
    el("h2", {}, `Held (${plan.held.length})`),
    list(plan.held.map((h) => el("li", {}, `${h.path} `, el("span", { class: "muted" }, `- ${h.reason}`)))),
    el("h2", {}, `Rejected (${plan.rejected.length})`), list(plan.rejected.map((p) => el("li", {}, p))),
  );
}

function reviewerOrError(verb) {
  const by = state.reviewer.trim();
  if (!by) { state.error = `Enter a reviewer name before ${verb}.`; render(); return null; }
  state.error = "";
  return by;
}

function exportDecisions() {
  const by = reviewerOrError("exporting");
  if (!by) return;
  const out = buildDecisions(state, by);
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(out, null, 2)}\n`], { type: "application/json" }));
  const a = el("a", { href: url, download: "decisions.json" });
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  render();
}

async function saveToDa() {
  const by = reviewerOrError("saving");
  if (!by) return;
  state.saving = true;
  state.saved = "";
  render();
  try {
    await saveDecisions(state.da, buildDecisions(state, by));
    state.saved = publishCommand(state.da.cs);
  } catch (err) {
    state.error = `Could not save decisions: ${err.message}`;
  }
  state.saving = false;
  render();
}

function renderExport() {
  const signedIn = state.da && state.reviewer && state.da.identified;
  const input = el("input", { type: "text", id: "reviewer", value: state.reviewer, "aria-label": "Reviewer name", readonly: signedIn ? true : false });
  input.addEventListener("input", () => { state.reviewer = input.value; });
  return el("section", { class: "card", "aria-label": "Export" },
    el("div", { class: "actions" },
      el("label", { for: "reviewer" }, "Reviewer: "), input,
      state.da
        ? el("button", { class: "primary", id: "save-decisions", disabled: state.saving, onclick: saveToDa }, state.saving ? "Saving..." : "Save decisions")
        : el("button", { class: "primary", onclick: exportDecisions }, "Export decisions")),
    state.error ? el("p", { class: "error", role: "alert" }, state.error) : "",
    state.saved
      ? el("div", { id: "saved", role: "status" },
          el("p", {}, `Decisions saved to DA (/.content-ci/decisions/${state.da.cs}.json). Publish with:`),
          el("pre", {}, el("code", {}, state.saved)))
      : "",
  );
}

function render() {
  const focusId = document.activeElement?.id;
  renderHeader();
  document.getElementById("main").replaceChildren(
    el("div", { class: "layout" }, renderList(), el("div", {}, renderDetail(), renderPlan(), renderExport())),
  );
  if (focusId) document.getElementById(focusId)?.focus();
}

async function load() {
  const da = await detectDaMode({ search: location.search });
  let src = new URLSearchParams(location.search).get("src") ?? "./sample/review.json";
  try {
    if (da) {
      state.da = da;
      const who = reviewerFromSdk(da);
      if (who) { state.reviewer = who; da.identified = true; }
      state.bundle = await fetchBundle(da);
      src = `/.content-ci/reviews/${da.cs}.json`;
    } else {
      const res = await fetch(src);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.bundle = await res.json();
    }
    const first = ORDER.flatMap((s) => state.bundle.report.pages.filter((p) => p.status === s))[0];
    state.selected = first?.path ?? null;
    render();
  } catch (err) {
    document.getElementById("main").replaceChildren(el("p", { class: "error", role: "alert" }, `Could not load ${src}: ${err.message}`));
  }
}

load();
