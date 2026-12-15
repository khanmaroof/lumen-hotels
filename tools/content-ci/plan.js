// Same rules as planPublish in packages/pipeline/src/gate.ts. Keep in sync (see src/plan.test.ts).

/** @returns {{publish: string[], rejected: string[], held: {path: string, reason: string}[]}} */
export function planPublish(report, decisions, { approveAllClean }) {
  const plan = { publish: [], rejected: [], held: [] };
  for (const page of report.pages) {
    const d = decisions[page.path];
    if (d?.action === "reject") {
      plan.rejected.push(page.path);
    } else if (page.status === "clean") {
      if (approveAllClean || d?.action === "approve") plan.publish.push(page.path);
      else plan.held.push({ path: page.path, reason: "clean page awaiting approval" });
    } else if (page.status === "warn") {
      if (d?.action === "approve") plan.publish.push(page.path);
      else plan.held.push({ path: page.path, reason: "warnings need explicit approval" });
    } else if (d?.action === "approve" && d.override === true) {
      plan.publish.push(page.path);
    } else if (d?.action === "approve") {
      plan.held.push({ path: page.path, reason: "blocked page approved without override" });
    } else {
      plan.held.push({ path: page.path, reason: "blocked: needs approval with override" });
    }
  }
  return plan;
}
