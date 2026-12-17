import { goFinish, openLanding } from "../actions.js";
import { $, el, icon, loader, plural } from "../dom.js";
import { formatDate, hooks, info, pages, params, readyCount, run, state } from "../state.js";
import { renderFinish } from "./finish.js";
import { renderOverview } from "./overview.js";
import { renderProblem, renderProblems } from "./problems.js";
import { renderReviews } from "./reviews.js";
import { renderPageScreen } from "./page.js";
import { planPublish } from "../plan.js";
import { publishCommand } from "../mode.js";
import { loadErrorText, maskEmail, outcome, saveErrorText, summary } from "../copy.js";

export function renderTop() {
  const top = $("top");
  top.hidden = false;
  const h1 = el("h1", {}, "Review the agent's changes");
  if (state.view === "reviews") {
    top.replaceChildren(); // the landing has its own heading
    top.hidden = true;
    return;
  }
  const back = state.canList ? el("button", { type: "button", class: "btn quiet back", id: "all-reviews", onclick: openLanding }, "← All reviews") : "";
  if (!state.bundle) {
    top.replaceChildren(back, h1);
    return;
  }
  top.hidden = true; // the overview and the page carry their own headings inside the scrolling page
  top.replaceChildren();
}

export function renderBanners() {
  const out = [];
  if (!state.da && !params.get("src")) {
    out.push(el("aside", { class: "infobar", "aria-label": "Sample data" }, icon("info"),
      state.sdk ? "This is a sample review. Nothing you do here is saved to your site." : "You're looking at sample data. Open this panel from da.live to review a real run."));
  }
  if (state.saveError) {
    out.push(el("div", { class: "banner error", role: "alert", id: "save-error" },
      el("h2", {}, "Your review wasn't saved"),
      el("p", {}, saveErrorText(state.saveError.message)),
      el("details", {}, el("summary", {}, "Technical details"), el("div", { class: "tech" }, state.saveError.message)),
      el("div", { class: "actions" }, el("button", { type: "button", class: "btn quiet", id: "dismiss-error", onclick: () => { state.saveError = null; state.focusId = "save-decisions"; hooks.render(); } }, "Dismiss"))));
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
      el("div", { class: "actions" }, el("button", { type: "button", class: "btn quiet", id: "dismiss-saved", onclick: () => { state.saved = null; state.focusId = "save-decisions"; hooks.render(); } }, "Dismiss"))));
  }
  return out;
}

export function renderFoot() {
  const foot = $("foot");
  if (state.view !== "review" || state.route.view === "finish") {
    foot.hidden = true;
    foot.replaceChildren();
    return;
  }
  foot.hidden = false;
  const plan = planPublish(state.bundle.report, state.decisions, { approveAllClean: state.approveAllClean });
  const c = outcome(plan).counts;
  foot.replaceChildren(
    el("div", { class: "next" }, el("span", { class: "h" }, "If you finish now"),
      el("span", {}, el("b", {}, c[0].n), " publish"), el("span", {}, el("b", {}, c[1].n), " keep the live version"), el("span", {}, el("b", {}, c[2].n), " won't publish")),
    el("div", { class: "save" }, el("button", { type: "button", class: "btn accent", id: "finish-review", onclick: goFinish }, "Finish review…")));
}

export function stateCard(iconName, tone, title, text, ...extra) {
  return el("main", { class: "center" }, el("div", { class: "state" },
    icon(iconName, `xl i-${tone}`), el("h2", {}, title), el("p", {}, text), ...extra));
}

const backBtn = () => (state.canList ? el("button", { type: "button", class: "btn quiet back", id: "all-reviews", onclick: openLanding }, "← All reviews") : "");

export function renderApp() {
  const app = $("app");
  if (state.view === "loading") {
    app.replaceChildren(el("main", { class: "center", "aria-busy": "true" }, loader("Opening the review…")));
  } else if (state.view === "error") {
    const { message, src } = state.loadError;
    app.replaceChildren(stateCard("warn", "blocked", "This review couldn't be opened", loadErrorText(message),
      el("button", { type: "button", class: "btn accent", id: "retry", onclick: () => hooks.load() }, "Try again"),
      el("details", {}, el("summary", {}, "Technical details"), el("div", { class: "tech" }, `Could not load ${src}: ${message}`))));
  } else if (state.view === "reviews") {
    app.replaceChildren(renderReviews());
  } else if (state.view === "empty") {
    app.replaceChildren(...renderBanners(), stateCard("ok", "clean", "Nothing to review",
      "The agent did not change any pages in this run, so there is nothing to approve."));
  } else {
    app.replaceChildren(...renderBanners(), state.route.view === "page" ? renderPageScreen() : state.route.view === "finish" ? renderFinish(backBtn()) : state.route.view === "problems" ? renderProblems(backBtn()) : state.route.view === "problem" ? renderProblem(backBtn()) : renderOverview(state.canList ? el("button", { type: "button", class: "btn quiet back", id: "all-reviews", onclick: openLanding }, "← All reviews") : ""));
  }
}


