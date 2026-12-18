// Plain-language copy for the review panel: findings, page names, outcomes and errors.
// DOM-free so it can be unit tested (see src/copy.test.ts). Technical detail stays in `tech`, one click away.

/** Status labels and the line under each group heading. */
export const STATUS = {
  blocked: { label: "Blocked", hint: "changed something it shouldn't" },
  warn: { label: "Needs a look", hint: "probably fine, please check" },
  clean: { label: "Ready", hint: "passed every check" },
};

const SECTION = { offers: "Offers", locations: "Locations", faq: "FAQ", stories: "Stories", rooms: "Rooms" };
const AREA = { offers: "offer pages", locations: "location pages", faq: "FAQ pages", stories: "story pages", rooms: "room pages" };

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const lower = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);
const clean = (s) => String(s ?? "").replace(/[\s ]+/g, " ").trim();
const q = (s) => `“${s}”`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const firstSegment = (path) => path.split("/").filter(Boolean)[0] ?? "";

/** "/offers/summer-beach-escape-3" -> "Offers" (empty for top-level pages). */
export function sectionName(path) {
  const parts = path.split("/").filter(Boolean);
  if (parts.length < 2) return "";
  return SECTION[parts[0]] ?? cap(parts[0].replace(/-/g, " "));
}

/** The page's own title when known, else a readable form of the last path segment. */
export function pageName(path, title) {
  if (clean(title)) return clean(title);
  const slug = path.split("/").filter(Boolean).pop();
  return slug ? cap(slug.replace(/[-_]+/g, " ")) : "Home page";
}

/** Find a text segment's original wording (checks may report text lower-cased). */
function original(needle, text) {
  const n = clean(needle).toLowerCase();
  if (!n || !text) return null;
  for (const seg of [...(text.after ?? []), ...(text.before ?? [])]) {
    const t = clean(seg.text);
    const i = t.toLowerCase().indexOf(n);
    if (i >= 0) return t.slice(i, i + n.length);
  }
  return null;
}
const sentenceCase = (s, text) => original(s, text) ?? cap(clean(s));

/** Segment text containing `needle`, from `before` or `after`. */
function sentenceWith(needle, segs) {
  const n = clean(needle);
  if (!n || !segs) return null;
  return segs.map((s) => clean(s.text)).find((t) => t.includes(n)) ?? null;
}

// Claim nouns: [the-form, a-form, Short label, plural for "… on offer pages are protected"]
const NOUN = {
  price: ["the price", "a price", "Price", "Prices"],
  percentage: ["the percentage", "a percentage", "Percentage", "Percentages"],
  discount: ["the discount", "a discount", "Discount", "Discounts"],
  date: ["the date", "a date", "Date", "Dates"],
  "date-range": ["the dates", "dates", "Dates", "Dates"],
  "opening-hours": ["the opening hours", "opening hours", "Opening hours", "Opening hours"],
  quantity: ["this number", "a number", "Number", "Numbers"],
  number: ["this number", "a number", "Number", "Numbers"],
  entity: ["this name", "a name", "Name", "Names"],
};

function claimNoun(f, ctx) {
  const t = f.claimType;
  if (t === "percentage") {
    const d = f.details ?? {};
    const s = sentenceWith(d.afterText, ctx.text?.after) ?? sentenceWith(d.beforeText, ctx.text?.before) ?? "";
    if (/\b(off|save|saving|discount)\b/i.test(s)) return NOUN.discount;
  }
  return NOUN[t] ?? ["this value", "a value", "Value", "Values"];
}

const taskQuote = (ctx) => (clean(ctx.task) ? q(lower(clean(ctx.task).replace(/\.$/, ""))) : "");

function claimCopy(f, ctx) {
  const d = f.details ?? {};
  // Opening hours read better normalised ("07:00–10:00") than as written ("07:00 to 10:00").
  const hours = f.claimType === "opening-hours";
  const b = clean(hours ? (d.before ?? d.beforeText) : (d.beforeText ?? d.before));
  const a = clean(hours ? (d.after ?? d.afterText) : (d.afterText ?? d.after));
  const [the, an, label, many] = claimNoun(f, ctx);
  const change = d.change ?? "changed";
  const were = /^(the opening hours|the dates|dates|opening hours)$/.test(the) ? "were" : "was";
  const headline =
    change === "added" ? `${cap(an)} ${were} added: ${a}`
    : change === "removed" ? `${cap(an)} ${were} removed: ${b}`
    : `${cap(the.replace(/^this /, "a "))} changed from ${b} to ${a}`;
  const short =
    change === "added" ? `${label} added: ${a}`
    : change === "removed" ? `${label} removed: ${b}`
    : `${label} changed: ${b} → ${a}`;
  const task = taskQuote(ctx);
  const area = AREA[firstSegment(f.path)] ?? "these pages";
  let why;
  let fix;
  if (f.severity === "block") {
    why = `${task ? `The task only asked to ${task}, so` : "The task did not ask for this, so"} ${the} should not have changed. ${many} on ${area} are protected.`;
    fix = change === "removed"
      ? `Reject the change to keep ${b} on the page. If it should go, publish anyway and say why.`
      : change === "added"
        ? `Reject the change, or publish anyway if ${a} is correct and say why.`
        : `Reject the change to keep ${b} on the live site. If ${a} is correct, publish anyway and say why.`;
  } else {
    why = "The task did not ask for this change, so check that it is right.";
    fix = change === "removed" ? `Approve if ${b} should go, otherwise reject the change.` : `Approve if ${a} is correct, otherwise reject the change.`;
  }
  return {
    headline, short, why, fix,
    before: sentenceWith(d.beforeText, ctx.text?.before), after: sentenceWith(d.afterText, ctx.text?.after),
    mark: { before: clean(d.beforeText) || null, after: clean(d.afterText) || null },
  };
}

function legalCopy(f) {
  const d = f.details ?? {};
  const block = d.blockName && d.blockName !== "default" ? ` in the ${d.blockName} section` : "";
  const change = d.change ?? "changed";
  return {
    headline: change === "added" ? "New legal text was added" : change === "removed" ? "Legal text was removed" : "Legal text changed",
    short: change === "added" ? "Legal text added" : change === "removed" ? "Legal text removed" : "Legal text changed",
    why: `This is legal text${block}, and the task did not ask to change it.`,
    fix: change === "removed" ? "Approve if the text should go, otherwise reject the change." : "Approve if the new wording is correct, otherwise reject the change.",
    before: d.beforeText != null ? clean(d.beforeText) : null,
    after: d.afterText != null ? clean(d.afterText) : null,
    diff: true,
  };
}

const blockTitle = (b) => cap(String(b ?? "page").replace(/-/g, " "));
const num = (msg, re) => (msg.match(re) ?? [])[1];

function structureCopy(f) {
  const d = f.details ?? {};
  const Block = blockTitle(d.block);
  const where = d.row ? `Item ${d.row} of the ${Block} section` : `The ${Block} section`;
  const rule = f.ruleId ?? "";
  const missing = rule.match(/^missing-(.+)-cell$/);
  if (missing) {
    const col = missing[1].replace(/-/g, " ");
    const item = /s$/.test(String(d.block ?? "")) ? String(d.block).replace(/s$/, "").replace(/-/g, " ") : null;
    return {
      headline: item ? `A ${item} lost its ${col}` : `The ${Block} section lost its ${col}`,
      short: item ? `A ${item} lost its ${col}` : `${Block} lost its ${col}`,
      why: `${where} has no ${col} now, so the page may show a gap or a broken layout.`,
      fix: `Open the page in the editor and add the ${col} back, or reject the change.`,
    };
  }
  const m = f.message ?? "";
  switch (rule) {
    case "too-few-rows":
      return { headline: `The ${Block} section has too few items`, short: `${Block}: too few items`,
        why: `It has ${num(m, /has (\d+) row/) ?? "fewer"} now and needs at least ${num(m, /at least (\d+)/) ?? "more"}, so it may not display correctly.`,
        fix: "Add the missing items in the editor, or reject the change." };
    case "too-many-rows":
      return { headline: `The ${Block} section has too many items`, short: `${Block}: too many items`,
        why: `It has ${num(m, /has (\d+) row/) ?? "more"} now and allows at most ${num(m, /at most (\d+)/) ?? "fewer"}, so it may not display correctly.`,
        fix: "Remove the extra items in the editor, or reject the change." };
    case "extra-cell":
      return { headline: `An item in the ${Block} section has an extra part`, short: `${Block}: an item has an extra part`,
        why: `${where} has more parts than this section supports, so it may not display correctly.`,
        fix: "Remove the extra part in the editor, or reject the change." };
    case "too-long":
      return { headline: `Text is too long for the ${Block} section`, short: `${Block}: text too long`,
        why: `${where} has ${num(m, /has (\d+) characters/) ?? "more"} characters; the limit is ${num(m, /max (\d+)/) ?? "lower"}.`,
        fix: "Shorten it in the editor, or reject the change." };
    case "disallowed-content":
      return { headline: `The ${Block} section holds content it doesn't support`, short: `${Block}: unsupported content`,
        why: `${where} now contains ${num(m, /holds (.+?) content/) ?? "content"}, but only ${num(m, /allowed: (.+)$/) ?? "other content"} is allowed there.`,
        fix: "Change it in the editor, or reject the change." };
    case "unknown-variant":
      return { headline: `The ${Block} section uses a style that doesn't exist`, short: `${Block}: unknown style`,
        why: `${q(num(m, /variant "(.+)"/) ?? "?")} is not a known style for this section, so it will show with the default look.`,
        fix: "Pick an existing style in the editor, or reject the change." };
    default:
      return { headline: `The ${Block} section changed shape`, short: `${Block} changed shape`, why: m, fix: "Check the page in the editor, or reject the change." };
  }
}

function qualityCopy(f, ctx) {
  const d = f.details ?? {};
  const rule = f.ruleId ?? "";
  if (rule === "missing-alt") return {
    headline: "An image has no description", short: "An image has no description",
    why: "People who use screen readers won't know what the image shows.",
    fix: "Add a short description (alt text) to the image in the editor, or reject the change.",
  };
  if (rule === "heading-order") return {
    headline: "A heading skips levels", short: "A heading skips levels",
    why: `${q(sentenceCase(d.text ?? "", ctx.text))} jumps from heading level ${d.from} to ${d.to}, which makes the page harder to follow with a screen reader.`,
    fix: `Make it a level ${Number(d.from) + 1} heading in the editor, or reject the change.`,
  };
  if (rule === "banned-word") return {
    headline: `Uses a word the brand avoids: ${q(d.word)}`, short: `Uses a word the brand avoids: ${q(d.word)}`,
    why: "The brand rules for this site don't allow this word.",
    fix: "Reword it in the editor, or reject the change.",
  };
  if (rule === "missing-disclaimer") {
    const line = sentenceCase(d.text ?? "", ctx.text);
    return {
      headline: `A required line is missing: ${q(line)}`, short: "A required line is missing",
      why: "Pages like this one must include this line.",
      fix: "Add the line back in the editor, or reject the change.",
    };
  }
  if (rule === "axe-failed") return {
    headline: "The accessibility check couldn't run", short: "Accessibility check couldn't run",
    why: "This page is held so that a person can look at it.", fix: "Open the preview and check the page.",
  };
  if (rule.startsWith("axe-")) {
    const help = clean((f.message ?? "").replace(/\s*\([^)]*\)\s*$/, ""));
    return {
      headline: `Accessibility problem: ${lower(help)}`, short: `Accessibility: ${lower(help)}`,
      why: d.impact ? `Rated ${d.impact} for people who use assistive technology.` : "This makes the page harder to use with assistive technology.",
      fix: "Fix it in the editor, or reject the change.", link: d.helpUrl,
    };
  }
  return { headline: clean(f.message), short: clean(f.message), why: "", fix: "" };
}

function visualCopy(f) {
  const d = f.details ?? {};
  const width = Number(d.width) < 700 ? "mobile" : "desktop";
  if (f.ruleId === "render-failed") return {
    headline: "We couldn't check how the page looks", short: "Couldn't check how the page looks",
    why: `The page did not load at ${width} width, so it is held for a person to look at.`, fix: "Open the preview and check the page.",
  };
  const pct = d.ratio != null ? `${Math.round(Number(d.ratio) * 100)}%` : "A large part";
  return {
    headline: "The page looks very different", short: `Looks different on ${width}`,
    why: `${pct} of the page looks different at ${width} width. Check that the layout still works.`,
    fix: "Open the preview and compare it with the live page.",
  };
}

const KIND = { "offer-term": "Offer terms", amenity: "What's included", policy: "A policy", entity: "A name", legal: "Legal wording", other: "A detail" };

/** The page in da.live was not what was live when the agent started (D39). */
function baselineCopy(f) {
  switch (f.ruleId) {
    case "unpublished-before-run":
      return {
        headline: "This page had unpublished edits before the agent started",
        short: "Unpublished edits from before the run",
        why: "Someone edited the page in da.live after it was last published. Those edits aren't in this comparison, which starts from that draft, but publishing puts them live together with the agent's change.",
        fix: "Open the page in da.live and check those edits before you approve.",
      };
    case "not-live-before-run":
      return {
        headline: "This page wasn't live before the agent started",
        short: "Not live before the run",
        why: "Publishing puts the whole page live, not only the agent's change. Rolling back restores it in da.live but can't take it offline.",
        fix: "Approve only if the whole page is ready to go live.",
      };
    default:
      return {
        headline: "Couldn't check what was live before the agent started",
        short: "Live version not checked",
        why: "The page may have had unpublished edits in da.live. If it did, publishing puts them live too.",
        fix: "If you're not sure, check the page's history in da.live.",
      };
  }
}

function semanticCopy(f) {
  const d = f.details ?? {};
  const kind = KIND[d.kind] ?? "A detail";
  const b = d.before != null ? clean(d.before) : null;
  const a = d.after != null ? clean(d.after) : null;
  const what = b && a ? `${q(b)} became ${q(a)}.` : a ? `${q(a)} was added.` : b ? `${q(b)} was removed.` : "";
  const verb = "changed";
  return {
    headline: d.change === "added" ? `${kind}: something was added` : d.change === "removed" ? `${kind}: something was removed` : `${kind} ${verb}`,
    short: d.change === "added" ? `${kind}: something added` : d.change === "removed" ? `${kind}: something removed` : `${kind} ${verb}`,
    why: [what, clean(d.reason), "An AI check flagged this, so use your own judgement."].filter(Boolean).join(" "),
    fix: "Approve if the page still says what you mean, otherwise reject the change.",
    before: b, after: a, diff: Boolean(b && a),
  };
}

// Page-health findings (check: "health"): what visitors would see, then what to do.
const screenOf = (d) => (Number.isFinite(Number(d.width)) && d.width != null ? (Number(d.width) < 700 ? "on phones" : "on a computer") : "");
const withScreen = (s, on) => (on ? `${s} ${on}` : s);
// [singular with article, singular, plural] by resource type
const RESOURCE = {
  image: ["A picture", "picture", "pictures"],
  script: ["A script", "script", "scripts"],
  stylesheet: ["A style file", "style file", "style files"],
  fetch: ["Some content", "piece of content", "pieces of content"],
  xhr: ["Some content", "piece of content", "pieces of content"],
};
const resourceOf = (t) => RESOURCE[t] ?? ["A file", "file", "files"];

/** `on`: screen phrase for `short`; undefined reads it from the finding's width, "" leaves it out. */
function healthCopy(f, on) {
  const d = f.details ?? {};
  const Block = blockTitle(d.block);
  const at = on ?? screenOf(d);
  switch (f.ruleId) {
    case "block-not-loaded": {
      const stuck = d.reason === "not-loaded";
      return {
        headline: stuck ? `The ${Block} section is stuck loading` : `The ${Block} section didn't load`,
        short: withScreen(stuck ? `${Block}: stuck loading` : `${Block}: didn't load`, at),
        why: stuck
          ? "It never finished loading, so visitors may see a gap or an unfinished section."
          : "Visitors see an empty space where it should be. It worked on the live page.",
        fix: "Open the page in the editor and check that section, or reject the change.",
        blockName: Block,
      };
    }
    case "block-empty":
      return {
        headline: `The ${Block} section is empty`, short: withScreen(`${Block}: empty`, at),
        why: "Visitors see a gap where it should be. It had content on the live page.",
        fix: "Add its content back in the editor, or reject the change.",
        blockName: Block,
      };
    case "console-error":
      return {
        headline: "A script on the page reported an error", short: "A script reported an error",
        why: "Part of the page may not work as it did. Visitors usually won't see a message.",
        fix: "Ask a developer to take a look, or reject the change.",
      };
    case "request-failed": {
      const [noun] = resourceOf(d.resourceType);
      return {
        headline: `${noun} the page needs didn't load`, short: `${noun} didn't load`,
        why: "Visitors may see a gap or a part that doesn't work.",
        fix: "Check the link in the editor, or reject the change.",
      };
    }
    case "mobile-overflow": {
      const px = Number(d.scrollWidth) - Number(d.viewportWidth);
      return {
        headline: "The page is wider than a phone screen", short: "Page is wider than a phone screen",
        why: `On phones, visitors can scroll sideways.${px > 0 ? ` It is about ${px} px too wide.` : ""}`,
        fix: "Shorten the wide part in the editor, or reject the change.",
      };
    }
    case "image-broken":
      return {
        headline: "A picture isn't showing", short: withScreen("A picture isn't showing", at),
        why: `Visitors see an empty box instead of the image${d.block ? ` in the ${Block} section` : ""}.`,
        fix: "Replace the image in the editor, or reject the change.",
        ...(d.block ? { blockName: Block } : {}),
      };
    case "image-missing":
      return {
        headline: `A picture is gone from the ${Block} section`, short: withScreen(`A picture is gone from ${Block}`, at),
        why: "It was there on the live page.",
        fix: "Add the picture back in the editor, or reject the change.",
        blockName: Block,
      };
    case "section-collapsed":
      return {
        headline: "A part of the page has disappeared", short: withScreen("A part of the page disappeared", at),
        why: "A section that was visible on the live page now takes up no space.",
        fix: "Check the page in the editor, or reject the change.",
      };
    case "health-failed":
      return {
        headline: "We couldn't check whether the page works", short: "Couldn't check that the page works",
        why: "This page is held so that a person can look at it.", fix: "Open the preview and check the page.",
      };
    default:
      return { headline: clean(f.message), short: clean(f.message), why: "", fix: "" };
  }
}

/** What makes two health findings the same problem (ignores the screen width it was seen at, and where it sits on the page). */
function healthKey(f) {
  const { width, status, message, rect, beforeRect, ...rest } = f.details ?? {};
  if (f.ruleId === "request-failed") return String(rest.url ?? "").split("?")[0];
  return JSON.stringify(rest);
}

/** Several findings of one health rule on a page, as one issue. */
function healthMany(group) {
  const uniq = [...new Map(group.map((f) => [healthKey(f), f])).values()];
  const widths = new Set(group.map((f) => screenOf(f.details ?? {})));
  const one = healthCopy(uniq[0], widths.size === 1 ? undefined : "");
  const n = uniq.length;
  if (n === 1) return one;
  const rule = uniq[0].ruleId;
  const of = (get) => new Set(uniq.map((f) => get(f.details ?? {})));
  switch (rule) {
    case "block-not-loaded": {
      const stuck = [...of((d) => d.reason === "not-loaded")].every(Boolean);
      return {
        headline: stuck ? `${n} sections are stuck loading` : `${n} sections didn't load`, short: stuck ? `${n} sections stuck loading` : `${n} sections didn't load`,
        why: stuck ? "They never finished loading, so visitors may see gaps or unfinished sections." : "Visitors see empty spaces where they should be. They worked on the live page.",
        fix: "Open the page in the editor and check those sections, or reject the change.",
      };
    }
    case "block-empty":
      return { headline: `${n} sections are empty`, short: `${n} sections are empty`,
        why: "Visitors see gaps where they should be. They had content on the live page.", fix: "Add their content back in the editor, or reject the change." };
    case "console-error":
      return { headline: `Scripts on the page reported ${n} errors`, short: `Scripts reported ${n} errors`,
        why: one.why, fix: one.fix };
    case "request-failed": {
      const types = of((d) => d.resourceType);
      const [, , many] = resourceOf(types.size === 1 ? [...types][0] : undefined);
      return { headline: `${n} ${many} the page needs didn't load`, short: `${n} ${many} didn't load`, why: one.why, fix: one.fix };
    }
    case "image-broken":
      return { headline: `${n} pictures aren't showing`, short: `${n} pictures aren't showing`,
        why: "Visitors see empty boxes instead of the images.", fix: "Replace the images in the editor, or reject the change." };
    case "image-missing":
      return { headline: `${n} pictures are gone from the page`, short: `${n} pictures are gone`,
        why: "They were there on the live page.", fix: "Add the pictures back in the editor, or reject the change." };
    case "section-collapsed":
      return { headline: `${n} parts of the page have disappeared`, short: `${n} parts of the page disappeared`,
        why: "Sections that were visible on the live page now take up no space.", fix: one.fix };
    default:
      return one;
  }
}

/** What makes findings "the same problem" on different pages: claims by what kind of fact changed, everything else by rule. */
export const issueKey = (f) => (f.check === "claims" ? `claims:${f.claimType ?? "other"}` : `${f.check}:${f.ruleId ?? "other"}`);

const TITLES = {
  "quality:missing-alt": "Pictures without a description",
  "quality:heading-order": "Headings that skip a level",
  "quality:banned-word": "Words the brand avoids",
  "structure:missing-image-cell": "Cards missing their picture",
};

/** The name of a problem that can show up on several pages: "Prices changed", else the first page's own headline. */
export function problemTitle(key, issue) {
  const [check, rule] = String(key).split(":");
  if (key === "claims:terms") return "Terms changed";
  if (check === "claims") return `${(NOUN[rule] ?? ["", "", "", "Values"])[3]} changed`;
  return TITLES[key] ?? issue?.headline ?? "Something changed";
}

/**
 * One finding in plain words.
 * @param {object} f Finding from the report.
 * @param {{task?: string, text?: {before?: object[], after?: object[]}}} ctx
 * @returns {{headline: string, short: string, why: string, fix: string, severity: string,
 *   before?: string|null, after?: string|null, mark?: {before: string|null, after: string|null}, diff?: boolean, link?: string,
 *   tech: {check: string, rule: string, message: string}}}
 */
export function describe(f, ctx = {}) {
  let c;
  if (f.check === "claims" && f.claimType === "legal") c = legalCopy(f);
  else if (f.check === "claims") c = claimCopy(f, ctx);
  else if (f.check === "structure") c = structureCopy(f);
  else if (f.check === "quality") c = qualityCopy(f, ctx);
  else if (f.check === "visual") c = visualCopy(f);
  else if (f.check === "semantic") c = semanticCopy(f);
  else if (f.check === "health") c = healthCopy(f);
  else if (f.check === "baseline") c = baselineCopy(f);
  else c = { headline: clean(f.message), short: clean(f.message), why: "", fix: "" };
  return { ...c, key: issueKey(f), severity: f.severity, tech: { check: f.check, rule: f.ruleId ?? f.claimType ?? "", message: f.message } };
}

const RANK = { block: 2, warn: 1, info: 0 };

/** A rectangle with finite x, y, w, h (visual regions say width/height), else null. */
function rectOf(r) {
  if (!r || typeof r !== "object") return null;
  const out = { x: Number(r.x), y: Number(r.y), w: Number(r.w ?? r.width), h: Number(r.h ?? r.height) };
  return Object.values(out).every(Number.isFinite) ? out : null;
}

/**
 * Where a finding's problem is on the screenshots: health findings give `rect` (after page) and `beforeRect` (live page),
 * visual findings give each changed region. No geometry, no boxes.
 */
function boxesOf(f) {
  const d = f.details ?? {};
  const width = Number(d.width);
  if (d.width == null || !Number.isFinite(width)) return [];
  if (f.check === "visual") return (Array.isArray(d.regions) ? d.regions : []).flatMap((r) => (rectOf(r) ? [{ width, rect: rectOf(r) }] : []));
  const rect = rectOf(d.rect);
  if (!rect) return [];
  const beforeRect = rectOf(d.beforeRect);
  return [{ width, rect, ...(beforeRect ? { beforeRect } : {}) }];
}

const preExisting = (f) => f.details?.preExisting === true || /pre-existing/i.test(f.message ?? "");
const allowedByIntent = (f) => /\[allowed by intent\]/.test(f.message ?? "") || f.details?.intended === true;

/**
 * Issues that need a decision (block/warn, most severe first) and notes (info), for one page. Each issue has `boxes`:
 * `{width, rect, beforeRect?}` for every place it can be shown on a screenshot (empty when the findings have no geometry).
 * A number change inside a changed legal sentence is shown as one issue about the terms.
 */
export function pageIssues(page, ctx = {}) {
  const flagged = page.findings.filter((f) => f.severity !== "info");
  const legal = flagged.filter((f) => f.check === "claims" && f.claimType === "legal");
  const merged = new Set();
  const issues = [];
  for (const l of legal) {
    const lb = clean(l.details?.beforeText);
    const la = clean(l.details?.afterText);
    const inner = flagged.find((f) => f !== l && f.check === "claims" && f.claimType !== "legal" && !merged.has(f)
      && lb.includes(clean(f.details?.beforeText)) && la.includes(clean(f.details?.afterText)));
    if (!inner) continue;
    merged.add(l).add(inner);
    const c = describe(inner, ctx);
    const lc = describe(l, ctx);
    const worst = RANK[inner.severity] >= RANK[l.severity] ? inner.severity : l.severity;
    const b = clean(inner.details?.beforeText);
    const a = clean(inner.details?.afterText);
    issues.push({
      ...lc, key: "claims:terms", severity: worst,
      headline: `The terms changed from ${b} to ${a}`, short: `Terms changed: ${b} → ${a}`,
      fix: worst === "block" ? c.fix : lc.fix,
      tech: [c.tech, lc.tech],
      boxes: [],
    });
  }
  // The same page-health problem seen several times (e.g. four broken images) is one issue.
  const health = new Map();
  for (const f of flagged) {
    if (merged.has(f)) continue;
    if (f.check !== "health") { issues.push({ ...describe(f, ctx), tech: [describe(f, ctx).tech], boxes: boxesOf(f) }); continue; }
    const key = `${f.ruleId}|${f.severity}`;
    if (!health.has(key)) { const at = []; health.set(key, at); issues.push(at); }
    health.get(key).push(f);
  }
  for (let i = 0; i < issues.length; i++) {
    if (!Array.isArray(issues[i])) continue;
    const group = issues[i];
    const first = describe(group[0], ctx);
    const boxes = group.flatMap(boxesOf);
    issues[i] = group.length === 1 ? { ...first, tech: [first.tech], boxes }
      : { ...healthMany(group), key: first.key, severity: first.severity, tech: group.map((f) => describe(f, ctx).tech), boxes };
  }
  issues.sort((x, y) => RANK[y.severity] - RANK[x.severity]);

  const notes = { preExisting: [], allowed: [], other: [] };
  for (const f of page.findings.filter((x) => x.severity === "info")) {
    const c = describe(f, ctx);
    if (preExisting(f)) notes.preExisting.push(c.headline);
    else if (allowedByIntent(f)) notes.allowed.push(c.short);
    else notes.other.push(c.short);
  }
  return { issues, notes };
}

/** One line for the page list. */
export function pageReason(page, ctx = {}) {
  const { issues } = pageIssues(page, ctx);
  if (!issues.length) return "Passed every check";
  return issues.length > 1 ? `${issues[0].short} (and ${issues.length - 1} more)` : issues[0].short;
}

/** What a decision means, as shown next to a page. */
export function decisionLabel(d, { approvedAll = false } = {}) {
  if (d?.action === "reject") return "Rejected";
  if (d?.action === "approve") return d.override ? "Publishing anyway" : "Approved";
  return approvedAll ? "Approved" : "";
}

/** "What happens next" lines for a publish plan ({publish, held, rejected}). */
export function outcome(plan) {
  const p = plan.publish.length;
  const h = plan.held.length;
  const r = plan.rejected.length;
  return {
    counts: [
      { key: "publish", n: p, text: "will publish" },
      { key: "held", n: h, text: "held" },
      { key: "rejected", n: r, text: r ? "won't publish · previous version can be restored" : "won't publish" },
    ],
    saved: [
      p ? `${plural(p, "page")} will go live the next time publishing runs.` : "No pages will go live yet.",
      h ? `${plural(h, "page")} ${h === 1 ? "is" : "are"} held. ${h === 1 ? "It stays" : "They stay"} on preview and nothing changes on the live site.` : "",
      r ? `${plural(r, "page")} ${r === 1 ? "was" : "were"} rejected. ${r === 1 ? "Its" : "Their"} previous version was saved before the agent ran and can be restored.` : "",
    ].filter(Boolean),
  };
}

/** Summary headline and parts for the top of the panel. */
export function summary(s) {
  return {
    headline: s.pages === 1 ? "1 page changed" : `${s.pages} pages changed`,
    parts: [
      { key: "clean", n: s.clean, text: "ready to publish" },
      { key: "warn", n: s.warn, text: s.warn === 1 ? "needs a look" : "need a look" },
      { key: "blocked", n: s.blocked, text: "blocked" },
    ],
  };
}

const httpStatus = (msg) => Number((String(msg).match(/HTTP (\d{3})/) ?? [])[1]) || 0;

/** Plain words for a failure to open a review. */
export function loadErrorText(message) {
  const s = httpStatus(message);
  if (s === 404) return "The review for this run was not found. It may not have been uploaded yet, or the link is out of date.";
  if (s === 401 || s === 403) return "You don't have access to this review. Sign in to da.live again, or ask the site owner for access.";
  if (/JSON|Unexpected token|parse/i.test(message)) return "The review file is damaged and can't be read.";
  return "The review couldn't be loaded. Check your connection and try again.";
}

/** Plain words for a failure to save decisions. */
export function saveErrorText(message) {
  const s = httpStatus(message);
  if (s === 401 || s === 403) return "Your review couldn't be saved because your sign-in has expired or you don't have access. Sign in to da.live again and save once more.";
  return "Your review couldn't be saved. Check your connection and try again. Your decisions are still here.";
}

/** "mo.khan@example.com" -> "m•••@example.com"; other strings unchanged. */
export function maskEmail(s) {
  return String(s ?? "").replace(/([^\s@])[^\s@]*@/g, "$1•••@");
}

// ---- the reviews landing ----

export const LANDING = {
  title: "Content reviews",
  intro: "Changes made by AI agents wait here until someone on your team approves them. Nothing publishes before that.",
  filters: { waiting: "Waiting for you", saved: "Saved", published: "Published", all: "All" },
  steps: [
    "An agent edits pages in da.live. Its changes are kept as drafts.",
    "Every changed page is tested: prices, dates, legal lines, layout and how it looks.",
    "You decide per page. Only approved pages publish; the rest keep the live version.",
  ],
  empty: "No reviews yet. When an agent finishes a batch of edits, its review shows up here.",
  offline: "Open this panel from da.live to see your site's reviews. You can still try the sample.",
};

/** "31 · 21 ready · 3 to look at · 7 blocked" (zero parts are left out). */
export function pagesLine(d) {
  const parts = [[d.clean, "ready"], [d.warn, "to look at"], [d.blocked, "blocked"]].filter(([n]) => n > 0).map(([n, t]) => `${n} ${t}`);
  return [String(d.total), ...parts].join(" · ");
}

// An IMS user id (what older decisions hold) is not a name; only a real address is shown.
const looksLikeEmail = (s) => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(String(s ?? ""));

/** Who approved, for a sentence: only a real address is shown (an IMS id is not a name). */
export const approvedBy = (by) => { const names = (Array.isArray(by) ? by : []).filter(looksLikeEmail); return names.length ? ` Approved by ${names.join(", ")}.` : ""; };

/** One History entry for a page from the published record (see `pageEvents` in reviews.js): [heading, detail]. */
export function historyEntry(e) {
  if (e.kind === "published") return ["Published", `Live on the site.${approvedBy(e.by)}`];
  return e.live
    ? ["Restored and published", "Went back to the version saved before the agent ran, and that version is live again."]
    : ["Restored, not published", "Went back to the version saved before the agent ran. The live page still shows the published version until the restore is published."];
}

/** Where a review stands, in words (see `standing` in reviews.js). */
export function standingText(s) {
  if (!s) return "Open to see";
  if (s.kind === "published") return s.live === 0 ? "Published, then restored" : `Published · ${plural(s.count, "page")}`;
  if (s.kind === "partial") return `${s.decided} of ${s.total} decided`;
  if (s.kind === "saved") return looksLikeEmail(s.by) ? `Saved by ${s.by}` : "Saved";
  return "Waiting for you";
}

export const openLabel = (s) => (!s ? "Open" : s.kind === "partial" ? "Continue" : s.kind === "saved" || s.kind === "published" ? "View" : "Review");

/** Plain words for a failure to list the reviews. */
export function listErrorText(message) {
  const s = httpStatus(message);
  if (s === 401 || s === 403) return "You don't have access to this site's reviews. Sign in to da.live again, or ask the site owner for access.";
  return "The list of reviews couldn't be loaded. Check your connection and try again.";
}

/** "1 Dec, 14:30" */
export function shortDate(iso, ms) {
  const d = new Date(iso ?? ms);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
}

// ---- page detail: the test areas ----

export const AREAS = {
  claims: "Prices and dates",
  legal: "Legal lines",
  structure: "Page structure",
  wording: "Wording and quality",
  looks: "How it looks",
  loads: "Page loads cleanly",
  before: "Before the agent ran",
};
const LOADS_RULES = ["block-not-loaded", "block-empty", "console-error", "request-failed"];

/** The area of the page a finding belongs to (a key of AREAS). */
export function areaOf(f) {
  const rule = String(f.ruleId ?? f.claimType ?? "");
  if (f.check === "claims") return rule.startsWith("legal") ? "legal" : "claims";
  if (f.check === "structure") return "structure";
  if (f.check === "visual") return "looks";
  if (f.check === "health") return LOADS_RULES.includes(rule) ? "loads" : "looks";
  if (f.check === "baseline") return "before";
  if (f.check === "quality" && rule === "missing-disclaimer") return "legal";
  return "wording"; // quality, semantic and anything unknown
}

/**
 * One chip per area that has findings, worst result first (then in the order of AREAS). Areas with no findings get no chip: the report does not say
 * which checks ran, so "passed" is only claimed for the page as a whole (status "clean").
 * @returns {{key: string, label: string, state: "block" | "warn" | "info"}[]}
 */
export function areas(page) {
  const rank = { block: 0, warn: 1, info: 2 };
  const worst = {};
  for (const f of page.findings ?? []) {
    const k = areaOf(f);
    const s = rank[f.severity] === undefined ? "info" : f.severity;
    if (!(k in worst) || rank[s] < rank[worst[k]]) worst[k] = s;
  }
  return Object.entries(worst).map(([key, state]) => ({ key, label: AREAS[key], state })).sort((a, b) => rank[a.state] - rank[b.state] || Object.keys(AREAS).indexOf(a.key) - Object.keys(AREAS).indexOf(b.key));
}
