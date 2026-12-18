// Finish: Publish and Rollback through the Worker (D37). Only in da.live; offline there is no Worker and nothing shows.
import { askJob, cancelJob, publishNow, rollbackNow } from "../actions.js";
import { el, icon, loader, plural } from "../dom.js";
import { formatDate, info, pages, state } from "../state.js";
import { livePaths } from "../reviews.js";
import { planFor } from "../publish.js";

/** Pages done so far, kept between 0 and the total: the Worker counts its own pages, which can differ from the plan. */
const doneCount = (job) => Math.min(job.total, Math.max(0, job.total - (job.left ?? job.total)));

const nameList = (paths) => {
  const list = paths.map((p) => pages().find((x) => x.path === p)).filter(Boolean).map((p) => info(p).name);
  return list.length > 6 ? `${list.slice(0, 6).join(", ")} and ${list.length - 6} more` : list.join(", ");
};

const details = (job) => el("details", {}, el("summary", {}, "Technical details"), el("div", { class: "tech" }, `${job.error.status ? `HTTP ${job.error.status}: ` : ""}${job.error.message}`));

/** The job in progress, or its outcome. */
function jobCard(job, plan) {
  const word = job.action === "rollback" ? "Roll back" : "Publish";
  if (job.phase === "confirm") {
    const live = livePaths(state.published).length;
    const text = job.action === "publish"
      ? `Put ${plural(plan.publish.length, "approved page")} live? Your decisions are saved first. Pages you haven't approved stay as they are.`
      : `Take ${plural(live, "page")} back to the version saved before the agent ran, and put that version live? This undoes the whole run.`;
    return el("div", { class: "jobcard" }, el("p", {}, el("b", {}, text)),
      el("div", { class: "actions" },
        el("button", { type: "button", class: "btn accent", id: "job-go", onclick: job.action === "publish" ? publishNow : rollbackNow }, job.action === "publish" ? "Publish now" : "Roll back now"),
        el("button", { type: "button", class: "btn quiet", id: "job-cancel", onclick: cancelJob }, "Cancel")));
  }
  if (job.phase === "running") {
    const text = job.step === "saving" ? "Saving your decisions…"
      : job.action === "publish" ? `Publishing… ${doneCount(job)} of ${plural(job.total, "page")} done`
        : `Rolling back… ${doneCount(job)} of ${plural(job.total, "page")} done`;
    return el("div", { class: "jobcard", id: "job-status", tabindex: "-1" }, loader(text, { small: false }), el("p", { class: "muted" }, "Keep this tab open until it finishes."));
  }
  if (job.phase === "error") {
    return el("div", { class: "banner error", role: "alert", id: "job-status", tabindex: "-1" },
      el("h2", {}, `${word === "Publish" ? "Publishing" : "The rollback"} didn't finish`), el("p", {}, job.error.text), details(job),
      el("div", { class: "actions" },
        el("button", { type: "button", class: "btn accent", id: "job-go", onclick: job.action === "publish" ? publishNow : rollbackNow }, "Try again"),
        el("button", { type: "button", class: "btn quiet", id: "job-cancel", onclick: cancelJob }, "Dismiss")));
  }
  // done
  const r = job.result;
  if (job.action === "publish") {
    const none = !job.paths.length;
    if (job.already) {
      return el("div", { class: "banner", role: "status", id: "job-status", tabindex: "-1" },
        el("h2", {}, "Already published"),
        el("p", {}, "These pages were already put live from this review, maybe from another tab. Nothing was published twice."),
        el("div", { class: "actions" }, el("button", { type: "button", class: "btn quiet", id: "job-cancel", onclick: cancelJob }, "Dismiss")));
    }
    return el("div", { class: `banner${none ? " error" : ""}`, role: "status", id: "job-status", tabindex: "-1" },
      el("h2", {}, none ? "Nothing was published" : `Published ${plural(job.paths.length, "page")}`),
      none ? el("p", {}, "Every approved page was edited after the check ran, so none of them went live.") : el("p", {}, "They're live on the site now. You can roll the whole run back below."),
      job.changed.length ? el("p", {}, el("b", {}, `${plural(job.changed.length, "page")} changed after the check and ${job.changed.length === 1 ? "was" : "were"} held back: `), `${nameList(job.changed)}. Run the check again to review ${job.changed.length === 1 ? "it" : "them"}.`) : "",
      job.recorded ? "" : el("p", {}, "The pages are live, but this review couldn't write its published record, so reopening it may not show them as published."),
      el("div", { class: "actions" }, el("button", { type: "button", class: "btn quiet", id: "job-cancel", onclick: cancelJob }, "Dismiss")));
  }
  return el("div", { class: "banner", role: "status", id: "job-status", tabindex: "-1" },
    el("h2", {}, job.paths.length ? `Restored ${plural(job.paths.length, "page")}` : job.already ? "Already rolled back" : "Nothing to restore"),
    job.paths.length ? el("p", {}, "They went back to the version saved before the agent ran, and that version is live again.")
      : job.already ? el("p", {}, "This run was already rolled back, maybe from another tab. Nothing was restored twice.") : "",
    r.needsUnpublish?.length ? el("p", {}, el("b", {}, `${plural(r.needsUnpublish.length, "page")} can't be restored automatically: `), `${nameList(r.needsUnpublish)}. The agent added ${r.needsUnpublish.length === 1 ? "it" : "them"}, so there is no earlier version. Unpublish ${r.needsUnpublish.length === 1 ? "it" : "them"} by hand in da.live.`) : "",
    r.notLiveBefore?.length ? el("p", {}, el("b", {}, `${plural(r.notLiveBefore.length, "page")} ${r.notLiveBefore.length === 1 ? "is" : "are"} still live: `), `${nameList(r.notLiveBefore)}. ${r.notLiveBefore.length === 1 ? "It wasn't" : "They weren't"} live before the agent ran, so ${r.notLiveBefore.length === 1 ? "it was" : "they were"} restored in da.live but not put live. Unpublish ${r.notLiveBefore.length === 1 ? "it" : "them"} by hand in da.live.`) : "",
    r.held?.length ? el("p", {}, el("b", {}, `${plural(r.held.length, "page")} ${r.held.length === 1 ? "was" : "were"} left as ${r.held.length === 1 ? "it is" : "they are"}: `), `${nameList(r.held.map((h) => h.path))}. Someone edited ${r.held.length === 1 ? "it" : "them"} after ${r.held.length === 1 ? "it was" : "they were"} published, and rolling back would throw that edit away. Change ${r.held.length === 1 ? "it" : "them"} by hand if you still need to.`) : "",
    job.recorded ? "" : el("p", {}, "The restore happened, but this review couldn't write its published record, so reopening it may not show it."),
    el("div", { class: "actions" }, el("button", { type: "button", class: "btn quiet", id: "job-cancel", onclick: cancelJob }, "Dismiss")));
}

/** The Publish / Rollback block for the Finish screen; an empty string offline. */
export function renderPublish() {
  if (!state.da) return "";
  const plan = planFor(state);
  const record = state.published;
  const live = livePaths(record).length;
  const readOnly = state.canWrite === false;
  const job = state.job;
  const parts = [];
  if (job) parts.push(jobCard(job, plan));
  if (!job || job.phase === "done") {
    if (live) {
      const at = record.publishes.at(-1).at;
      parts.push(el("div", { class: "jobrow" },
        el("p", {}, icon("ok"), ` ${plural(live, "page")} live from this review since ${formatDate(at)}.`),
        el("button", { type: "button", class: "btn secondary", id: "job-start", disabled: readOnly, onclick: () => askJob("rollback") }, "Roll back this run…")));
    } else if (!record?.publishes.length && plan.publish.length && !(job?.action === "publish")) {
      parts.push(el("div", { class: "jobrow" },
        el("p", {}, `${plural(plan.publish.length, "page")} approved. Publishing saves your decisions, then puts them live.`),
        el("button", { type: "button", class: "btn accent", id: "job-start", disabled: readOnly, onclick: () => askJob("publish") }, `Publish ${plural(plan.publish.length, "page")}…`)));
    } else if (!record?.publishes.length && !plan.publish.length) {
      parts.push(el("p", { class: "muted", id: "job-none" }, "Approve at least one page to publish."));
    }
  }
  return el("section", { class: "fpublish", "aria-label": "Publish" }, ...parts);
}
