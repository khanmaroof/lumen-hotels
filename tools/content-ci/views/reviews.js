// The landing: the site's reviews, newest first, with where each one stands.
import { openLanding, openReview, openSample } from "../actions.js";
import { $, el, icon } from "../dom.js";
import { LANDING, listErrorText, openLabel, pagesLine, shortDate, standingText } from "../copy.js";
import { FILTERS, countByFilter, filterReviews } from "../reviews.js";
import { hooks, state } from "../state.js";

const reviews = () => state.reviews;

function row(it) {
  const d = it.digest;
  const loading = !d && !it.error && state.reviews.status === "ready";
  const task = d
    ? [el("q", { class: "task-q" }, d.task || "(no task recorded)"), el("small", {}, d.agent)]
    : [el("span", { class: "muted" }, it.error ? "This review couldn't be read" : it.cs), it.error ? el("small", {}, el("details", {}, el("summary", {}, "Technical details"), el("div", { class: "tech" }, it.error))) : ""];
  const s = it.standing;
  return el("tr", {},
    el("td", { class: "what" }, ...task),
    el("td", {}, d ? pagesLine(d) : ""),
    el("td", {}, shortDate(d?.startedAt, it.lastModified)),
    el("td", {}, it.error ? "" : d ? el("span", { class: `pill ${s?.kind === "saved" || s?.kind === "published" ? "green" : "gray"}` }, standingText(s)) : loading ? el("span", { class: "muted" }, "Not checked yet") : ""),
    el("td", {}, el("button", { type: "button", class: "btn secondary", id: `open-${it.cs}`, onclick: () => openReview(it.cs) }, it.error ? "Open" : openLabel(s)),
    ));
}

function results() {
  const { items, filter, query } = reviews();
  const shown = filterReviews(items, filter, query);
  if (!shown.length) return el("p", { class: "muted", id: "reviews-none" }, query ? "No reviews match your search." : filter === "saved" ? "No saved reviews yet." : "Nothing is waiting for you.");
  return el("table", { class: "reviews" },
    el("thead", {}, el("tr", {}, ["What the agent was asked to do", "Pages", "Arrived", "Where it stands", el("span", { class: "visually-hidden" }, "Open")].map((h) => el("th", { scope: "col" }, h)))),
    el("tbody", {}, shown.map(row)));
}

function dynamic() {
  const r = reviews();
  if (r.status === "loading" || r.status === "idle") return el("p", { class: "muted", "aria-busy": "true" }, "Looking for reviews…");
  if (r.status === "offline") return el("p", { class: "muted" }, LANDING.offline);
  if (r.status === "error") {
    return el("div", { class: "banner error", role: "alert" },
      el("h2", {}, "The reviews couldn't be listed"),
      el("p", {}, listErrorText(r.error)),
      el("details", {}, el("summary", {}, "Technical details"), el("div", { class: "tech" }, r.error)),
      el("div", { class: "actions" }, el("button", { type: "button", class: "btn secondary", id: "retry", onclick: () => openLanding(true) }, "Try again")));
  }
  if (!r.items.length) return el("p", { class: "muted" }, LANDING.empty);
  const n = countByFilter(r.items);
  return el("div", {},
    el("div", { class: "filters", role: "group", "aria-label": "Show" },
      FILTERS.map((f) => el("button", {
        type: "button", class: "chip", id: `filter-${f}`, "aria-pressed": String(r.filter === f),
        onclick: () => { r.filter = f; refreshLanding(); $(`filter-${f}`)?.focus(); },
      }, `${LANDING.filters[f]} · ${n[f]}`))),
    el("div", { id: "reviews-results" }, results()));
}

/** Fill the list in place (the search box keeps its text and caret while reviews arrive). */
export function refreshLanding() {
  const box = $("reviews-dynamic");
  if (box) box.replaceChildren(dynamic());
}

export function renderReviews() {
  const site = state.sdk ? `${state.sdk.org} / ${state.sdk.repo}` : "";
  const r = reviews();
  const search = el("input", {
    type: "search", id: "review-search", value: r.query, placeholder: "Search reviews", "aria-label": "Search reviews",
    oninput: (e) => { r.query = e.target.value; const res = $("reviews-results"); if (res) res.replaceChildren(results()); },
  });
  return el("main", { class: "landing", "aria-labelledby": "landing-title" },
    site ? el("p", { class: "muted site" }, site) : "",
    el("h1", { id: "landing-title" }, LANDING.title),
    el("p", { class: "intro" }, LANDING.intro),
    el("div", { class: "landing-tools" },
      search,
      el("button", { type: "button", class: "btn quiet", id: "try-sample", onclick: openSample }, "Try a sample review")),
    el("div", { id: "reviews-dynamic" }, dynamic()),
    el("ol", { class: "steps" }, LANDING.steps.map((t) => el("li", {}, t))));
}
