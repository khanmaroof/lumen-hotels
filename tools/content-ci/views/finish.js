// The last screen: what will publish, what won't, who is saving, and the save button.
import { exportDecisions, openProblems, saveToDa, toggleApproveAll } from "../actions.js";
import { $, el, icon, plural } from "../dom.js";
import { decidedCount } from "./../progress.js";
import { planPublish } from "../plan.js";
import { decisionsPath, publishCommand } from "../mode.js";
import { formatDate, info, pages, run, state } from "../state.js";
import { renderPublish } from "./publish.js";

const SHOWN = 8;

function names(paths, extra = () => "") {
  const list = paths.map((p) => pages().find((x) => x.path === p)).filter(Boolean);
  return el("ul", { class: "fnames" },
    list.slice(0, SHOWN).map((p) => el("li", {}, info(p).name, extra(p))),
    list.length > SHOWN ? el("li", { class: "muted" }, `and ${list.length - SHOWN} more`) : "");
}

function card(key, count, title, text, list) {
  return el("section", { class: `fcard ${key}`, "aria-labelledby": `f-${key}` },
    el("p", { class: "fnum", "aria-hidden": "true" }, String(count)),
    el("h2", { id: `f-${key}` }, `${title} `, el("span", { class: "visually-hidden" }, `(${plural(count, "page")})`)),
    text ? el("p", { class: "muted" }, text) : "", count ? list : "");
}

export function renderFinish(back) {
  const r = run();
  const all = pages();
  const plan = planPublish(state.bundle.report, state.decisions, { approveAllClean: state.approveAllClean });
  const readyOpen = all.filter((p) => p.status === "clean" && !state.decisions[p.path] && !state.approveAllClean).length;
  const blockedOpen = all.filter((p) => p.status === "blocked" && !state.decisions[p.path]).length;
  const identified = Boolean(state.da?.identified);
  const anyway = (p) => { const d = state.decisions[p.path]; return d?.override ? el("span", { class: "muted" }, ` (published anyway${d.reason ? `: “${d.reason}”` : ""})`) : ""; };

  const prompts = [
    readyOpen ? el("div", { class: "fprompt" }, icon("info"), el("p", {}, el("b", {}, `${plural(readyOpen, "ready page")} ${readyOpen === 1 ? "isn't" : "aren't"} approved yet. `), "They only changed wording the way the request asked."),
      el("button", { type: "button", class: "btn secondary", id: "approve-all-finish", onclick: toggleApproveAll }, `Approve all ${readyOpen} and update`)) : "",
    blockedOpen ? el("div", { class: "fprompt warn" }, icon("warn"), el("p", {}, el("b", {}, `${plural(blockedOpen, "blocked page")} ${blockedOpen === 1 ? "is" : "are"} still open. `), "Nothing unsafe will publish; they stay held until someone decides."),
      el("button", { type: "button", class: "btn quiet", id: "decide-blocked", onclick: openProblems }, "Decide them by problem")) : "",
  ];

  const signer = identified
    ? el("p", { class: "signer" }, "Signed as ", el("b", {}, state.reviewer), el("span", { class: "muted" }, " · from your da.live sign-in"))
    : el("div", { class: "field" },
      el("div", { class: "row1" }, el("label", { for: "reviewer" }, "Your name"),
        el("input", {
          type: "text", id: "reviewer", autocomplete: "name", value: state.reviewer,
          "aria-describedby": state.nameError ? "reviewer-error" : false, "aria-invalid": state.nameError ? "true" : false,
          oninput: (e) => { state.reviewer = e.target.value; if (state.nameError && state.reviewer.trim()) { state.nameError = false; $("reviewer-error")?.remove(); e.target.removeAttribute("aria-invalid"); } },
        })),
      state.nameError ? el("p", { class: "field-error", id: "reviewer-error", role: "alert" }, "Enter your name before saving.") : "");

  const readOnly = Boolean(state.da) && state.canWrite === false;
  const save = state.da
    ? el("button", { type: "button", class: "btn accent", id: "save-decisions", disabled: state.saving || readOnly, onclick: saveToDa }, state.saving ? "Saving…" : "Save and keep reviewing")
    : el("button", { type: "button", class: "btn accent", id: "save-decisions", onclick: exportDecisions }, "Download review file");

  return el("main", { class: "finish", "aria-labelledby": "finish-title" },
    back,
    el("h1", { id: "finish-title", tabindex: "-1" }, "Finish the review"),
    el("p", { class: "task" }, `“${r.task}” · ${r.agent.name ?? r.agent.id} · ${plural(all.length, "page")} · ${formatDate(r.startedAt)}`),
    el("div", { class: "fcards" },
      card("publish", plan.publish.length, "Will publish", "", names(plan.publish, anyway)),
      card("held", plan.held.length, "Not decided yet", "They keep the live version and stay in this review. Come back any time; your decisions so far are kept.", names(plan.held.map((h) => h.path))),
      card("rejected", plan.rejected.length, "Won't publish", "Their previous version was saved before the agent ran and can be restored.", names(plan.rejected))),
    ...prompts,
    renderPublish(),
    el("section", { class: "fsave", "aria-label": "Save" },
      signer,
      el("div", { class: "field" }, el("label", { for: "note" }, "Note for your team (optional)"),
        el("textarea", { id: "note", rows: "3", value: state.note, oninput: (e) => { state.note = e.target.value; } }, state.note)),
      el("p", { class: "muted" }, `Saving records who decided what. ${state.da ? "Publish puts the approved pages live; nothing else goes live." : plan.publish.length ? `Then publishing runs for the ${plural(plan.publish.length, "approved page")}; nothing else goes live.` : "Nothing goes live yet."}`),
      readOnly ? el("p", { class: "muted", id: "read-only" }, "You can read this review but not save decisions. Ask the site owner for write access.") : "",
      save),
    el("details", { class: "fdev" }, el("summary", {}, "For developers"),
      el("p", {}, `Decisions are saved to `, el("code", {}, state.da ? decisionsPath(state.da.cs) : "decisions.json"), "."),
      el("p", {}, "The gate publishes with ", el("code", {}, state.da ? publishCommand(state.da.cs) : "content-ci publish --bundle <bundle> --decisions decisions.json"), ".")),
    el("p", { class: "muted fdecided" }, `${decidedCount(all, state.decisions, state.approveAllClean)} of ${all.length} pages decided.`));
}
