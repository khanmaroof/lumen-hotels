// By problem: the same issue seen on several pages, as one group. DOM-free so it can be unit tested (see src/problems.test.ts).

const RANK = { block: 2, warn: 1 };

/**
 * @param {{path: string}[]} pages
 * @param {(page: object) => {key: string, severity: string, headline?: string}[]} issuesOf the page's issues (block / warn)
 * @param {(key: string, issue: object) => string} titleOf
 * @returns {{key: string, title: string, severity: "block" | "warn", items: {page: object, issue: object}[]}[]} blocked first, then by page count
 */
export function groupProblems(pages, issuesOf, titleOf) {
  const groups = new Map();
  for (const page of pages) {
    for (const issue of issuesOf(page)) {
      if (!RANK[issue.severity] || !issue.key) continue;
      let g = groups.get(issue.key);
      if (!g) groups.set(issue.key, (g = { key: issue.key, title: titleOf(issue.key, issue), severity: issue.severity, items: [] }));
      if (RANK[issue.severity] > RANK[g.severity]) g.severity = issue.severity;
      if (!g.items.some((x) => x.page === page)) g.items.push({ page, issue });
    }
  }
  return [...groups.values()].sort((a, b) => RANK[b.severity] - RANK[a.severity] || b.items.length - a.items.length || a.title.localeCompare(b.title));
}

/** Pages of the group with a decision of their own, and the total. A page decided because of another problem counts. */
export const groupProgress = (group, decisions) => ({ decided: group.items.filter((x) => decisions[x.page.path]).length, total: group.items.length });

/** Pages in the group that can still take a decision: none yet. */
export const openItems = (group, decisions) => group.items.filter((x) => !decisions[x.page.path]);

/** Pages of the group that a reason lets through: blocked pages with no decision. Pages that only need a look are approved plainly. */
export const overridable = (group, decisions) => openItems(group, decisions).filter((x) => x.page.status === "blocked");

export const findGroup = (groups, key) => groups.find((g) => g.key === key) ?? null;

/** The explanation to show above a group: only when every page's is the same, since some mention a page's own words. */
export const sharedWhy = (group) => (new Set(group.items.map((x) => x.issue.why)).size === 1 ? group.items[0].issue.why : "");
