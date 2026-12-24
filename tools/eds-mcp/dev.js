import { DA_EDIT, DA_SHEET, SITE_ORIGIN } from './config.js';
import { el, newTabLink } from './view.js';

/** After this long without a published change the author is asked about preview and publish. */
const WAIT_MS = 3 * 60 * 1000;

const [, site, org] = /^https:\/\/main--(.+)--(.+)\.aem\.live$/.exec(SITE_ORIGIN);

/** Where da.live edits a page or sheet of this site; null for any other address. */
export function editLink(canonicalUrl, kind) {
  if (!URL.canParse(canonicalUrl)) return null;
  const { origin, pathname } = new URL(canonicalUrl);
  if (origin !== SITE_ORIGIN) return null;
  if (kind === 'sheet') return `${DA_SHEET}/${org}/${site}${pathname.replace(/\.json$/, '')}`;
  return `${DA_EDIT}/${org}/${site}${pathname.replace(/\/$/, '/index')}`;
}

const at = (value) => new Date(value).toLocaleString('en-GB', {
  dateStyle: 'medium', timeStyle: 'short',
});

/** Words and wordings come from strangers: each keeps its writing direction to itself. */
const list = (texts) => texts.flatMap((text, i) => (i ? [', ', el('bdi', {}, text)] : [el('bdi', {}, text)]));

/** The title without the site's name, cut as the Worker cuts the titles it suggests. */
const shortTitle = (title) => /^(.*)\s[|\u2013\u2014-]\s/.exec(title)?.[1] ?? title;

/**
 * What to do about an open question: lines of text, and which of the buttons help. `edited` is true
 * when the page or sheet changed after the author opened it from here; any other change may have
 * nothing to do with the question.
 */
function advice({ suggestion, wordingOf }, draft, edited) {
  if (suggestion?.noAnswer) {
    return {
      lines: [['A page with this question is published, but it has no answer yet. Write the answer below the question, then preview and publish.']],
      open: 'Open page',
      noDraft: true,
    };
  }
  if (draft) {
    return {
      lines: [['Draft created, not published. Write the answer below the question, then preview and publish.']],
      open: 'Open the draft',
      noDraft: true,
    };
  }
  if (suggestion === undefined) return { lines: [] };
  if (suggestion === null) return { lines: [['No page on this site fits this question.']] };

  const {
    kind, title, missing, changed, unsure, hasRow,
  } = suggestion;
  if (kind === 'sheet') {
    if (hasRow) {
      return { lines: [[`The sheet "${title}" has a row for this, but it does not answer yet. Fill in or correct that row, then preview and publish.`]], open: 'Open sheet' };
    }
    if (edited && missing.length) {
      return { lines: [[`The sheet changed on ${at(changed)}, but no row has all of this. If the sheet cannot say it, put the question and answer on a page.`]], open: 'Open sheet' };
    }
    const lines = [[`This probably belongs in the sheet "${title}". Add or change the row, then preview and publish.`]];
    if (missing.length) lines.push(['The closest row lacks: ', ...list(missing), '.']);
    if (missing.length && changed) lines.push([`The sheet changed on ${at(changed)}, and still has no such row.`]);
    return { lines, open: 'Open sheet' };
  }
  if (!missing.length) {
    return { lines: [[`"${title}" has all these words, but an assistant said it does not answer. Make the answer clearer there.`]], open: 'Open page' };
  }
  const page = { open: 'Open page', copy: true, unsure };
  if (edited) {
    return { ...page, lines: [[`"${title}" changed on ${at(changed)}, but still lacks: `, ...list(missing), '. Add them, or copy the guest\'s question onto the page.']] };
  }
  // The page answers the question already, so its change is most likely that answer.
  if (wordingOf && !unsure) return { ...page, lines: [[`Add to "${title}", then preview and publish: `, ...list(missing), '.']] };
  const lines = unsure
    ? [[`No page clearly fits. The closest is "${title}", which lacks: `, ...list(missing), '. If the answer belongs there, add the guest\'s question and your answer; otherwise create a draft.']]
    : [
      [`This probably belongs on "${title}". Add the guest's question and your answer there, then preview and publish.`],
      ['Not on that page yet: ', ...list(missing), '. Assistants find the answer only if the page has these words.'],
    ];
  if (changed) lines.push([`The page changed on ${at(changed)}, and still lacks these words.`]);
  return { ...page, lines };
}

/** A wording no page answers, although a page answers the question it was asked for. */
function wordingLine({ wordingOf, suggestion }) {
  // A page with all its words is found, so only the first half is true then.
  const found = suggestion?.kind === 'page' && !suggestion.missing.length;
  return ['Another wording of "', el('bdi', {}, wordingOf), `", which is answered.${found ? '' : ' Assistants searching with this wording still find nothing.'}`];
}

/**
 * The parts of the panel that only `?env=dev` shows (P1-4): where an answer belongs, and whether it
 * worked.
 * What the author opened or created is known to this page only and is gone after a reload.
 */
export default function devView({ onChange, now = Date.now }) {
  /** By question: when the author opened its page, and that page's last change as known then. */
  const opened = new Map();
  /** By question: the link of the draft made for it. */
  const drafts = new Map();

  document.head.append(el('link', { rel: 'stylesheet', href: new URL('./dev.css', import.meta.url).href }));
  document.getElementById('covered-title').textContent = 'Answered';

  function waiting({ question, suggestion }) {
    const start = opened.get(question);
    if (!start || suggestion?.changed !== start.changed) return '';
    return now() - start.at < WAIT_MS
      ? 'Waiting for your change. This list checks the site by itself; a published change usually shows within 90 seconds.'
      : 'No published change seen yet. Did you preview and publish?';
  }

  function openButton(gap, href, label, id, secondary) {
    const link = newTabLink(href, label);
    link.className = secondary ? 'button secondary' : 'button accent';
    link.dataset.action = 'open';
    link.setAttribute('aria-describedby', id);
    const note = () => {
      opened.set(gap.question, { at: now(), changed: gap.suggestion?.changed });
      // After the click: the new row must not take the link away before the browser has followed
      // it.
      setTimeout(onChange);
    };
    link.addEventListener('click', note);
    link.addEventListener('auxclick', note);
    return link;
  }

  function copyButton(gap, item, id) {
    const button = el('button', {
      type: 'button', class: 'button quiet', 'data-action': 'copy', 'aria-describedby': id,
    }, 'Copy question');
    const result = el('span', { class: 'muted', role: 'status' });
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(gap.question);
        result.textContent = 'Copied. Paste it on the page, with your answer below it.';
      } catch {
        // A frame may not be allowed to use the clipboard.
        window.getSelection().selectAllChildren(item.querySelector('.question'));
        result.textContent = 'The question is selected. Press Ctrl+C, or Cmd+C on a Mac, to copy it.';
      }
    });
    return [button, result];
  }

  function extendOpen(item, gap) {
    const { id } = item.querySelector('.question');
    const draft = drafts.get(gap.question);
    const start = opened.get(gap.question);
    const { changed } = gap.suggestion ?? {};
    const {
      lines, open, noDraft, copy, unsure,
    } = advice(gap, draft, Boolean(start && changed && changed !== start.changed));
    if (gap.wordingOf) lines.unshift(wordingLine(gap));
    item.append(...lines.map((line) => el('p', { class: 'advice' }, ...line)));
    const wait = waiting(gap);
    if (wait) item.append(el('p', { class: 'advice waiting' }, wait));

    const actions = el('div', { class: 'row-actions' });
    const { canonicalUrl, kind } = gap.suggestion ?? {};
    const href = draft && !gap.suggestion?.noAnswer ? draft : editLink(canonicalUrl, kind);
    if (open && href) actions.append(openButton(gap, href, open, id, unsure));
    const create = item.querySelector('button');
    create.dataset.action = 'draft';
    if (noDraft) create.remove();
    else actions.append(create);
    if (copy) actions.append(...copyButton(gap, item, id));
    item.append(actions);
  }

  function extendAnswered(item, { question, answeredBy = {} }) {
    opened.delete(question);
    drafts.delete(question);
    const line = item.querySelector('.covered-by');
    const sheet = answeredBy.kind === 'sheet';
    const href = sheet && editLink(answeredBy.canonicalUrl, 'sheet');
    const shown = line.querySelector('a') ?? line;
    shown.textContent = shortTitle(shown.textContent);
    // The public address of a sheet is raw data, so its link opens the sheet in da.live.
    if (href) line.replaceChildren(newTabLink(href, answeredBy.title));
    line.prepend(sheet ? 'Answered by the sheet "' : 'Answered by "');
    line.append(answeredBy.changed ? `", changed ${at(answeredBy.changed)}` : '"');
  }

  return {
    /** Changes when a row must be drawn again although the list is the same. */
    signature: (gaps) => gaps.map((gap) => [waiting(gap), drafts.get(gap.question)]),
    summary: (open, answered) => `${open} open, ${answered} answered.`,
    drafted(question, link) {
      drafts.set(question, link);
      onChange();
    },
    extend(item, gap) {
      if (gap.alsoAsked?.length) {
        item.querySelector('.meta').after(el('p', { class: 'also muted' }, 'Also searched as: ', ...list(gap.alsoAsked)));
      }
      if (gap.status === 'open') extendOpen(item, gap);
      else extendAnswered(item, gap);
    },
  };
}
