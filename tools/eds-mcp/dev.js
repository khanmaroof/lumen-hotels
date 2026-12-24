import {
  DA_EDIT, DA_SHEET, SITE_ORIGIN, WORKERS,
} from './config.js';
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

const PREVIEW_ORIGIN = SITE_ORIGIN.replace(/\.aem\.live$/, '.aem.page');

/**
 * The path on this site that an address names: a path, an address of the site, or the da.live
 * edit or sheet address of one of its pages. Null for anything else.
 */
export function sitePath(input) {
  const text = input.trim();
  if (text.length > 300) return null;
  if (text.startsWith('/') && !text.startsWith('//')) return text.split(/[?#]/)[0];
  if (!URL.canParse(text)) return null;
  const url = new URL(text);
  if (url.origin === SITE_ORIGIN || url.origin === PREVIEW_ORIGIN) return url.pathname;
  const prefix = `#/${org}/${site}/`;
  if (url.origin !== new URL(DA_EDIT).origin || !url.hash.startsWith(prefix)) return null;
  const path = `/${url.hash.slice(prefix.length)}`;
  if (url.pathname === '/sheet') return `${path}.json`;
  if (url.pathname === '/edit') return path === '/index' ? '/' : path.replace(/\/index$/, '/');
  return null;
}

const at = (value) => new Date(value).toLocaleString('en-GB', {
  dateStyle: 'medium', timeStyle: 'short',
});

/** Words and wordings come from strangers: each keeps its writing direction to itself. */
const list = (texts) => texts.flatMap((text, i) => (i ? [', ', el('bdi', {}, text)] : [el('bdi', {}, text)]));

/** The title without the site's name, cut as the Worker cuts the titles it suggests. */
const shortTitle = (title) => /^(.*)\s[|\u2013\u2014-]\s/.exec(title)?.[1] ?? title;

const WHERE = 'Where to answer';
const WORDS = 'Words to include';
const LAST = 'Last page change';
const SHEET_LAST = 'Last sheet change';
const q = (title) => ['"', el('bdi', {}, title), '"'];

/** The words as chips; between them a comma that only a screen reader says. */
const chips = (words) => el('span', { class: 'chips' }, ...words.flatMap((word, i) => [
  ...(i ? [el('span', { class: 'sr-only' }, ', ')] : []),
  el('bdi', { class: 'chip' }, word),
]));

const whereTo = (...content) => ({ label: WHERE, content });
const words = (missing, hint) => ({
  label: WORDS,
  content: [chips(missing), ...(hint ? [el('span', { class: 'hint' }, hint)] : [])],
});
/**
 * Only a change the author made from here is called not enough, and then not by colour alone: the
 * status is said in words in the closed line, and the row only draws the bar. Any other change is
 * shown neutrally.
 */
function lastChange(label, changed, tail, edited) {
  if (!edited) return { label, content: [`${at(changed)}. ${tail}`] };
  return { label, content: [`Changed ${at(changed)}. ${tail}`], status: true };
}

const PAGE_HINT = 'Assistants find the answer only if the page has these words.';
const CLOSEST = 'If the answer belongs there, add the guest\'s question and your answer. Otherwise create a draft.';
/** What needs the author now is said in bold words at the start of the closed line. */
const needs = (text, ...rest) => [el('strong', {}, `${text} `), ...rest];

function sheetAdvice({
  title, missing, changed, hasRow, blank,
}, edited) {
  const open = 'Open sheet';
  if (blank) {
    return {
      line: needs('Blank still in it:', 'sheet ', ...q(title)),
      rows: [whereTo('A row is published with a blank still in it ([FILL IN ...]). Fill it in and publish again.')],
      open,
    };
  }
  if (hasRow) {
    return {
      line: ['Sheet ', ...q(title), ': row not filled in'],
      rows: [whereTo('The row for this is not filled in yet. Fill in or correct it, then preview and publish.')],
      open,
    };
  }
  if (edited && missing.length) {
    return {
      line: needs('Not enough yet:', 'sheet ', ...q(title)),
      rows: [
        whereTo('If the sheet cannot say it, put the question and answer on a page.'),
        words(missing),
        lastChange(SHEET_LAST, changed, 'No row has all of this.', true),
      ],
      open,
    };
  }
  const rows = [whereTo('Add or change a row, then preview and publish.')];
  if (missing.length) rows.push(words(missing, 'The closest row lacks these.'));
  if (missing.length && changed) rows.push(lastChange(SHEET_LAST, changed, 'Still no such row.', false));
  return { line: ['Closest sheet: ', ...q(title)], rows, open };
}

/**
 * What to do about an open question: the closed line, the labelled parts of the box that opens
 * from it, and which of the buttons help. `edited` is true when the page or sheet changed after
 * the author opened it from here; any other change may have nothing to do with the question.
 */
function advice({ suggestion, wordingOf }, draft, edited) {
  if (suggestion?.blank && suggestion.kind !== 'sheet') {
    return {
      line: needs('Blank still in it:', ...q(suggestion.title)),
      rows: [whereTo('The page is published with a blank ([FILL IN ...]) in it. Fill it in and publish again.')],
      open: 'Open page',
      noDraft: true,
    };
  }
  if (suggestion?.noAnswer) {
    return {
      line: needs('No answer yet:', ...q(suggestion.title)),
      rows: [whereTo('The page has the question and nothing below it. Write the answer below the question, then preview and publish.')],
      open: 'Open page',
      noDraft: true,
    };
  }
  if (draft) {
    return {
      line: needs('Draft not published.'),
      rows: [whereTo('Write the answer below the question, then preview and publish.')],
      open: 'Open the draft',
      noDraft: true,
    };
  }
  if (suggestion === undefined) return { line: ['Not worked out yet. The next update shows it.'], rows: [] };
  if (suggestion === null) {
    return { line: ['No page on this site fits. Create a draft page.'], rows: [], primaryDraft: true };
  }
  if (suggestion.kind === 'sheet') return sheetAdvice(suggestion, edited);

  const {
    title, missing, changed, unsure, known,
  } = suggestion;
  if (!missing.length) {
    return {
      line: [...q(title), ' has all the words'],
      rows: [whereTo('An assistant said it does not answer. Make the answer clearer there.')],
      open: 'Open page',
    };
  }
  const page = { open: 'Open page', copy: true, unsure };
  // A typed value the page has: the author adds the words near it and does not type a second copy.
  const already = known
    ? [{ label: 'Already on the page', content: [el('bdi', {}, `${known.label}: ${known.value}`), '. The missing words belong near it.'] }]
    : [];
  const stale = changed ? [lastChange(LAST, changed, edited ? 'It still lacks these words.' : 'These words are still missing.', edited)] : [];
  if (edited) {
    return {
      ...page,
      line: needs('Not enough yet:', ...q(title)),
      rows: [whereTo('Add the missing words, or copy the guest\'s question onto the page.'), words(missing), ...already, ...stale],
    };
  }
  // The page answers the question already, so its change is most likely that answer.
  if (wordingOf && !unsure) {
    return {
      ...page,
      line: ['Page ', ...q(title)],
      rows: [whereTo('Add the words below, then preview and publish.'), words(missing, PAGE_HINT), ...already],
    };
  }
  // A page named by the question is a place to look, not a claim: both buttons weigh the same.
  return {
    ...page,
    unsure: true,
    line: ['Closest page: ', ...q(title)],
    rows: [whereTo(CLOSEST), words(missing, PAGE_HINT), ...already, ...stale],
  };
}

/** The blank a suggested text leaves; the rest of it is the guest's or the site's writing. */
const BLANK = /(\[FILL IN(?::[^\]]*)?\])/u;
/** Spaces da.live asks about when they are pasted. */
const ODD_SPACES = /[\u00A0\u202F\u2007\u2009]/gu;

/** The text for the clipboard: plain spaces, and no line da.live would make a section break. */
const clean = (text) => String(text).replace(ODD_SPACES, ' ').split('\n')
  .filter((line) => line.trim() !== '---')
  .join('\n');
const escapeHtml = (text) => text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;');

/** A text with its blanks marked in words ("blank") as well as by a dashed outline. */
const withBlanks = (text) => text.split(BLANK).map((part, i) => (i % 2 === 0 ? part : el(
  'span',
  { class: 'blank' },
  el('span', { class: 'blank-tag' }, 'blank'),
  ' ',
  part,
)));

/** Puts paragraphs (or the cells of a row) on the clipboard as HTML and as plain text. */
async function toClipboard({ paragraphs, cells }) {
  const lines = (paragraphs ?? []).map(clean);
  // A tab or a line break inside a cell would split it in two when pasted.
  const row = (cells ?? []).map((cell) => clean(cell).replace(/[\t\r\n]+/gu, ' '));
  const html = cells
    ? `<table><tbody><tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr></tbody></table>`
    : lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
  const text = cells ? row.join('\t') : lines.join('\n');
  if (window.ClipboardItem && navigator.clipboard.write) {
    await navigator.clipboard.write([new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([text], { type: 'text/plain' }),
    })]);
  } else {
    await navigator.clipboard.writeText(text);
  }
}

const onSite = (url) => URL.canParse(url) && new URL(url).origin === SITE_ORIGIN;

function placeText({
  kind, text, block, rows,
}) {
  if (kind === 'after-question') return ['In the ', el('bdi', {}, block), ' block, add a new row after ', ...q(text), '.'];
  if (kind === 'end-of-block') return ['No question there is close to this one. Add a new row at the end of the ', el('bdi', {}, block), ' block.'];
  if (kind === 'near-line') return ['Near the text ', ...q(text), '.'];
  if (kind === 'sheet-rows') {
    const place = text ? [' The rows for ', ...q(text), rows ? ` are rows ${rows[0]} to ${rows[1]}, not counting the column names.` : ' are together.'] : [];
    return ['A new row.', ...place];
  }
  return ['No part of the page mentions this yet. Add it where it fits.'];
}

function relatedLines(related) {
  return el('ul', { class: 'related' }, ...related.map(({ text, canonicalUrl, title }) => el(
    'li',
    {},
    '"',
    el('bdi', {}, text),
    '" ',
    onSite(canonicalUrl) ? newTabLink(canonicalUrl, title) : el('bdi', {}, title),
  )));
}

/** The parts of a suggested text, as labelled rows. */
function suggestedRows({
  question, answer, place, related, row,
}) {
  const rows = [];
  if (row) {
    rows.push({
      label: 'Suggested row',
      content: [el('ul', { class: 'cells' }, ...row.map(({ column, text, blank }) => el(
        'li',
        {},
        el('span', { class: 'cell-name' }, column),
        ' ',
        el('bdi', { class: 'cell-value' }, ...(blank ? withBlanks(text) : [text])),
      )))],
    });
  } else {
    rows.push({
      label: 'Suggested text',
      content: [
        el('bdi', { class: 'sug-question' }, question),
        el('bdi', { class: 'sug-answer' }, ...withBlanks(answer)),
      ],
    });
  }
  rows.push({ label: row ? 'Where in the sheet' : 'Where on the page', content: placeText(place) });
  if (related.length) {
    rows.push({
      label: 'The site already says',
      content: [relatedLines(related), el('span', { class: 'hint' }, 'This may not answer the question. Check it before you use it.')],
    });
  }
  return rows;
}

/** The box: what the author does, as labelled parts. */
function todoBox(rows, name) {
  return el(
    'div',
    { class: 'todo', role: 'group', 'aria-label': name },
    el('dl', {}, ...rows.map(({ label, content, status }) => el(
      'div',
      { class: status ? 'todo-row stale' : 'todo-row' },
      el('dt', {}, label),
      el('dd', {}, ...content),
    ))),
  );
}

/** A wording no page answers, although a page answers the question it was asked for. */
function wordingLine({ wordingOf, suggestion }) {
  // A page with all its words is found, so only the first half is true then.
  const found = suggestion?.kind === 'page' && !suggestion.missing.length;
  return el('p', { class: 'wording muted' }, 'Another wording of "', el('bdi', {}, wordingOf), `", which is answered.${found ? '' : ' Assistants searching with this wording still find nothing.'}`);
}

const CHECK_TIMEOUT_MS = 20000;
const TEXT = {
  working: 'Checking the page and its copies on the live site…',
  notThisSite: 'Paste an address of this site, or a path that starts with /.',
  unreachable: 'The check can\'t be reached right now. Try again in a minute.',
  footer: 'Check each place and publish it yourself.',
};
const NOT_COMPARED = {
  times: 'the sentence does not give one opening and one closing time',
  'two-places': 'it names more than one place',
  'no-value': 'no price could be read',
  'another-sentence': 'another sentence on this page gives the sheet\'s hours',
};

const languages = new Intl.DisplayNames(['en'], { type: 'language' });
const language = (code) => {
  try {
    return languages.of(code) || code;
  } catch {
    return code;
  }
};

const named = (place) => (place.kind === 'sheet' ? `the sheet "${place.title}"` : 'this page');
const places = (n) => `${n} ${n === 1 ? 'place' : 'places'}`;

/** One place per page or sheet: a page that states a fact in two sentences is still one place. */
const distinct = (group) => [...new Map(group.map((place) => [place.path, place])).values()];

const verb = (group) => (group.length === 1 ? 'says' : 'say');

/** "The sheet "hours" and 2 other places", for the places that say one thing. */
function who(group) {
  const sheet = group.find((place) => place.kind === 'sheet');
  const others = group.length - (sheet ? 1 : 0);
  const parts = [
    ...(sheet ? [`the sheet "${sheet.title}"`] : []),
    ...(others ? [`${others} other ${others === 1 ? 'place' : 'places'}`] : []),
  ];
  return parts.join(' and ');
}

const upper = (text) => text[0].toUpperCase() + text.slice(1);

/**
 * When this page is the one that differs, the author may just have changed it: it says what this
 * page says and what the others say, and leaves the decision to the author. The price of the page
 * that was named is what the others are compared with; the others that agree are said first.
 */
function neutral({ kind, places: found, reference }, self) {
  const others = found.filter((place) => place.path !== self.path && place.compare !== 'unclear');
  const base = found.find((place) => place.path === reference);
  const agree = distinct(others.filter((place) => place.compare === 'same'));
  // Places that are the same as the reference say what it says, however they write it.
  const groups = [...Map.groupBy(
    others.filter((place) => place.compare !== 'same' || kind !== 'price'),
    (place) => (place.compare === 'same' ? base.value : place.value),
  )].map(([value, members]) => [value, distinct(members)]);
  const rest = groups.flatMap(([, members]) => members);
  const said = groups.length === 1
    ? `${upper(who(rest))} ${verb(rest)} ${groups[0][0]}.`
    : `The other places do not agree: ${groups.map(([value, members]) => `${value} (${who(members)})`).join('; ')}.`;
  const next = `If the new ${kind === 'price' ? 'price' : 'time'} is right, change them too; if not, correct this page.`;
  const lead = kind === 'price' && agree.length
    ? `This page and ${who(agree)} ${verb([self, ...agree])} ${self.value}.`
    : `This page says ${self.value}.`;
  return `${lead} ${said} ${next}`;
}

/**
 * Hours: the neutral line only when this page has one place with a time and no other place says the
 * same, so that it is clear which is the changed one. Prices: when another place differs.
 */
function isNeutral({ kind, places: found }, self) {
  const own = found.filter((place) => place.path === self.path && place.compare !== 'unclear');
  if (kind === 'price') return found.some((place) => place.compare === 'differs' && place.path !== self.path);
  return self.compare === 'differs' && own.length === 1
    && !found.some((place) => place.path !== self.path && place.value === self.value);
}

/** What the check found, as one line: how many places state it, and how many differ. */
function summary(fact) {
  const { places: found, reference, kind } = fact;
  const count = distinct(found).length;
  if (count === 1) return `Only ${named(found[0])} states this.`;
  const self = found.find((place) => place.self && place.kind === 'page');
  const differ = distinct(found.filter((place) => place.compare === 'differs')).length;
  if (self && isNeutral(fact, self)) return neutral(fact, self);
  const base = found.find((place) => place.path === reference) ?? found[0];
  const unclear = distinct(found.filter((place) => place.compare === 'unclear')).length;
  const lead = `Stated in ${places(count)}.`;
  if (differ) {
    return `${lead} ${differ} ${differ === 1 ? 'differs' : 'differ'} from ${named(base)} (${base.value}).`;
  }
  if (unclear) {
    return `${lead} None differ from ${named(base)} (${base.value}), but ${unclear} could not be compared.`;
  }
  return kind === 'hours'
    ? `${lead.slice(0, -1)}, all with the same times: ${base.value}.`
    : `${lead.slice(0, -1)}, all the same: ${base.value}.`;
}

const RANK = { differs: 0, unclear: 1, same: 2 };

/** The notes of one answer: what the check could not read, and what it left as last read. */
function noteLines({ notes }) {
  return notes.map(({
    code, name, date, paths, titles,
  }) => {
    if (code === 'sheet-stale') return `The sheet "${name}" could not be read just now. Its rows are as of ${at(date)}.`;
    if (code === 'sheet-gone') return `The site no longer serves the sheet "${name}". Its last known rows are shown.`;
    if (code === 'sheet-missing') return `The sheet "${name}" is not loaded, so hours cannot be compared with it.`;
    return `Not re-read in this check, shown as last read: ${(titles ?? paths).join(', ')}.`;
  });
}

/** One place of a fact. Text only: titles, values and sentences come from pages anyone writes. */
function placeItem(place) {
  const line = el('p', { class: 'place' });
  if (place.compare === 'differs') line.append(el('strong', { class: 'differs' }, 'Differs'), ' ');
  if (place.kind === 'sheet') {
    line.append(`Sheet "${place.title}"`);
  } else {
    const where = `${language(place.locale)}${place.self ? ', this page' : ''}`;
    line.append(el('bdi', {}, shortTitle(place.title)), ` (${where})`);
  }
  if (place.value) line.append(` · ${place.value}`);
  line.append(place.kind === 'sheet' ? ` · rows as of ${at(place.date)}` : ` · published ${at(place.date)}`);
  const href = editLink(place.canonicalUrl, place.kind);
  if (href) line.append(' · ', newTabLink(href, 'Open in da.live'));
  const item = el('li', { class: 'copy' }, line);
  if (place.written) item.append(el('p', { class: 'written muted', dir: 'auto' }, place.written));
  if (place.compare === 'unclear') {
    const why = place.reason === 'by-day'
      ? `the sheet has different hours by day (${place.detail}), and this gives one range`
      : NOT_COMPARED[place.reason] ?? NOT_COMPARED['no-value'];
    item.append(el('p', { class: 'muted' }, `Not compared: ${why}.`));
  }
  return item;
}

/** Those that differ first, then those not compared, then the same ones; each keeps its order. */
const ordered = (found) => [...found].sort((a, b) => RANK[a.compare] - RANK[b.compare]);

function factView(fact) {
  const view = el(
    'div',
    { class: 'fact' },
    el('h3', {}, el('bdi', {}, fact.label)),
    el('p', {}, summary(fact)),
    el('ul', { class: 'copies-list' }, ...ordered(fact.places).map((place) => placeItem(place))),
  );
  const same = fact.places.length > 1 && !fact.places.some((place) => place.compare === 'differs');
  if (fact.kind === 'hours' && same) {
    view.append(el('p', { class: 'muted' }, 'Days and closures written in the text are not compared.'));
  }
  if (fact.notFound.length) {
    const lacking = fact.notFound.map((page) => `${shortTitle(page.title)} (${language(page.locale)})`);
    view.append(el('p', { class: 'muted' }, `Not found on: ${lacking.join(', ')}. It may say this in other words, or not at all.`));
  }
  return view;
}

function answerView(answer) {
  const view = el('div', {});
  if (!answer.facts.length) {
    view.append(el('p', {}, `No hours or prices found on "${shortTitle(answer.title)}". This check reads prices and times in blocks, and sentences that name a place and a kind from a sheet of opening hours together with a time. Other facts, and the same fact in other words, are not compared.`));
  }
  view.append(...answer.facts.map(factView));
  view.append(...noteLines(answer).map((line) => el('p', { class: 'muted' }, line)));
  view.append(el('p', { class: 'muted' }, TEXT.footer));
  return view;
}

/**
 * "Check one page": the check with a fresh read, behind its own control. It lives in the block
 * under the difference line, which the list never redraws, so what the author typed and the result
 * stay where they are while the list refreshes.
 */
function checkPanel({ fetchFn }) {
  const input = el('input', {
    id: 'copies-path', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'copies-hint',
  });
  const form = el(
    'form',
    { id: 'copies-form', novalidate: '' },
    el('label', { for: 'copies-path' }, 'Page or sheet you changed'),
    el('div', { class: 'name' }, input, el('button', { type: 'submit', class: 'button accent' }, 'Check page')),
  );
  const status = el('p', { class: 'muted', role: 'status' });
  const result = el('div', { id: 'copies-result', tabindex: '-1' });
  const section = el(
    'div',
    { id: 'diff-check', class: 'diff-panel', hidden: '' },
    el('p', { id: 'copies-hint', class: 'muted' }, 'After you change hours or a price, read that page again now and see where else this site states it. Nothing is changed for you.'),
    form,
    status,
    result,
  );
  let run = 0;
  let pending;

  async function load(path) {
    pending = new AbortController();
    const url = `${WORKERS.dev}/copies.json?path=${encodeURIComponent(path)}`;
    const res = await fetchFn(url, {
      cache: 'no-store',
      credentials: 'omit',
      signal: AbortSignal.any([pending.signal, AbortSignal.timeout(CHECK_TIMEOUT_MS)]),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const answer = await res.json();
    if (!Array.isArray(answer?.facts) || !Array.isArray(answer.notes)) throw new Error('not an answer');
    return answer;
  }

  /** The author's own focus is not taken from them: only from the check's button, or nowhere. */
  function focusResult() {
    const active = document.activeElement;
    const free = !active || active === document.body || section.contains(active)
      || active.dataset.action === 'copies';
    if (free) result.focus();
  }

  async function find(address) {
    run += 1;
    const mine = run;
    pending?.abort();
    result.replaceChildren();
    const path = sitePath(address);
    if (path === null) {
      status.textContent = TEXT.notThisSite;
      return;
    }
    status.textContent = TEXT.working;
    try {
      const answer = await load(path);
      if (mine !== run) return;
      status.textContent = '';
      if (answer === null) {
        status.textContent = path.endsWith('.json')
          ? `${path} is not a sheet of opening hours, so there is nothing to compare.`
          : `This site has no page or sheet at ${path}.`;
        return;
      }
      result.append(answerView(answer));
      focusResult();
    } catch {
      // A newer check has taken over, or this one failed: the author is told only about the latter.
      if (mine === run) status.textContent = TEXT.unreachable;
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    find(input.value);
  });
  return {
    section,
    /** Fills the field with where the answer is and checks it. */
    check(path) {
      input.value = path;
      return find(path);
    },
  };
}

const DIFF_POLL_MS = 30 * 1000;
const DIFF_TIMEOUT_MS = 10 * 1000;
const NOT_COMPARED_ALL = 'Not compared: dates, other facts, and the same fact in other words. Check each place and publish it yourself.';

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** How old a read is, as an author says it: minutes and hours, and a date once it is a day old. */
function readText(iso, nowMs) {
  const minutes = Math.floor(Math.max(0, nowMs - Date.parse(iso)) / 60000);
  if (minutes < 1) return 'read just now';
  if (minutes < 60) return `read ${count(minutes, 'minute', 'minutes')} ago`;
  if (minutes < 24 * 60) return `read ${count(Math.floor(minutes / 60), 'hour', 'hours')} ago`;
  return `last read on ${new Date(iso).toLocaleDateString('en-GB', { dateStyle: 'medium' })}`;
}

/** Why part of the answer is missing, in the line's own few words. */
function lineNote(notes) {
  if (!notes.length) return '';
  if (notes.length > 1) return ' Some pages or sheets could not be read just now.';
  const [{ code, paths }] = notes;
  // The sheet's name is in the details: a name of any length would grow the line.
  if (code === 'sheet-stale') return ' The hours sheet could not be read just now.';
  if (code === 'sheet-gone') return ' The site no longer has the hours sheet.';
  if (code === 'sheet-missing') return ' The hours sheet is not loaded.';
  return ` ${count(paths.length, 'page', 'pages')} could not be read just now.`;
}

/**
 * The line as parts (text, and `bdi` for what comes from a page). "All agree" is said only when
 * something was compared and everything that could be read agrees and was read.
 */
function lineParts(answer) {
  const { counts, notes } = answer;
  if (!counts.facts) return [`No hours or prices could be compared.${lineNote(notes)}`];
  const stated = `${count(counts.facts, 'fact', 'facts')} on ${count(counts.places, 'page or sheet', 'pages and sheets')}`;
  if (counts.differ) {
    // Which fact it is, is in the details: a label of any length would grow the line.
    return [`${counts.differ} of ${count(counts.facts, 'fact', 'facts')} ${counts.differ === 1 ? 'differs' : 'differ'} between places.${lineNote(notes)}`];
  }
  if (!counts.unclear && !notes.length) return [`All hours and prices agree: ${stated}.`];
  return [`No differences found: ${stated}.${counts.unclear ? ' Not all places could be compared.' : ''}${lineNote(notes)}`];
}

/** The details: facts that differ or were not compared, then what is and is not compared. */
function detailsBody(answer) {
  const body = el('div', {});
  body.append(...answer.facts.map(factView));
  body.append(...noteLines(answer).map((line) => el('p', { class: 'muted' }, line)));
  if (answer.compared.length) {
    body.append(el('p', { class: 'muted' }, 'Compared: ', ...list(answer.compared), '. Prices in blocks, and opening hours from the sheet together with sentences that name a place, a kind and a time.'));
  }
  body.append(el('p', { class: 'muted' }, NOT_COMPARED_ALL));
  return body;
}

const isAnswer = (answer) => Array.isArray(answer?.facts) && Array.isArray(answer.notes)
  && Array.isArray(answer.compared) && Array.isArray(answer.readBetween)
  && [answer.counts?.facts, answer.counts?.places, answer.counts?.differ, answer.counts?.unclear]
    .every(Number.isInteger);

/**
 * The line above the lists, and what hangs from it. Its height is reserved (dev.css), the details
 * are opened by the author, and a poll changes the line's text only, and only when the result
 * changed: nothing opens, closes or moves by itself after the first draw.
 */
function differencesBlock({ fetchFn, now }) {
  const check = checkPanel({ fetchFn });
  const state = el('span', { id: 'diff-state', role: 'status' }, 'Comparing hours and prices…');
  const age = el('span', { class: 'diff-age muted' });
  const toggle = (label, id) => el('button', {
    type: 'button', class: 'button secondary', 'aria-expanded': 'false', 'aria-controls': id,
  }, label);
  const detailsButton = toggle('Details', 'diff-details');
  const checkButton = toggle('Check one page', 'diff-check');
  const details = el('div', { id: 'diff-details', class: 'diff-panel', hidden: '' });
  const block = el(
    'section',
    { id: 'differences', 'aria-label': 'Hours and prices' },
    el('div', { class: 'diff-row' }, el('p', { class: 'diff-line' }, state, ' ', age), el('div', { class: 'diff-actions' }, detailsButton, checkButton)),
    details,
    check.section,
  );
  block.hidden = true;

  let latest;
  let failures = 0;
  let key = state.textContent;
  let placeholder = false;
  /** What the open details show, to tell when a new answer is another one. */
  let shown = '';
  let timer;
  let loading = false;

  const isOpen = (button) => button.getAttribute('aria-expanded') === 'true';
  function setOpen(button, panel, open) {
    button.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
  }
  const signature = ({
    counts, facts, notes, compared,
  }) => JSON.stringify([counts, facts, notes, compared]);
  function fillDetails() {
    placeholder = !latest;
    shown = latest ? signature(latest) : '';
    detailsButton.textContent = 'Details';
    details.replaceChildren(latest ? detailsBody(latest) : el('p', { class: 'muted' }, 'Still comparing…'));
  }
  function openDetails() {
    fillDetails();
    setOpen(detailsButton, details, true);
  }

  detailsButton.addEventListener('click', () => {
    if (isOpen(detailsButton) && detailsButton.textContent === 'Details') {
      setOpen(detailsButton, details, false);
    } else openDetails();
  });
  /** Open details do not refill by themselves; the button offers the new result. */
  function offerNew() {
    const label = isOpen(detailsButton) && latest && !placeholder && signature(latest) !== shown
      ? 'Show new result' : 'Details';
    if (detailsButton.textContent !== label) detailsButton.textContent = label;
  }
  checkButton.addEventListener('click', () => setOpen(checkButton, check.section, !isOpen(checkButton)));

  /** The line says the same thing again only when the result is another one. */
  function paint() {
    const shownLatest = latest && failures < 2 ? latest : undefined;
    let parts = ['Comparing hours and prices…'];
    if (shownLatest) parts = lineParts(shownLatest);
    else if (failures) parts = ['Hours and prices could not be compared just now. The question list is not affected.'];
    const next = parts.map((part) => (typeof part === 'string' ? part : part.textContent)).join('');
    if (next !== key) {
      key = next;
      state.replaceChildren(...parts);
    }
    const text = shownLatest ? `Oldest one ${readText(shownLatest.readBetween[0], now())}.` : '';
    if (age.textContent !== text) age.textContent = text;
    // Only a placeholder is replaced in open details: the answer the author is waiting for.
    if (placeholder && latest && isOpen(detailsButton)) fillDetails();
    offerNew();
  }

  async function load() {
    const res = await fetchFn(`${WORKERS.dev}/differences.json`, {
      cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(DIFF_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const answer = await res.json();
    if (!isAnswer(answer)) throw new Error('not an answer');
    return answer;
  }

  async function poll() {
    clearTimeout(timer);
    timer = undefined;
    if (loading || document.visibilityState === 'hidden') return;
    loading = true;
    try {
      latest = await load();
      failures = 0;
    } catch {
      // One failed poll after an answer changes nothing: the answer is a little older.
      failures += 1;
    }
    loading = false;
    paint();
    timer = setTimeout(poll, DIFF_POLL_MS);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' || timer !== undefined || loading) return;
    poll();
  });

  let revealed = false;
  return {
    block,
    check: (path) => {
      setOpen(checkButton, check.section, true);
      return check.check(path);
    },
    start: poll,
    /**
     * Shown with the first list, or when it failed: with the answer if it is there in time, and
     * then open when something differs.
     */
    reveal() {
      if (revealed) return;
      revealed = true;
      block.hidden = false;
      if (latest && failures === 0 && latest.counts.differ > 0) openDetails();
    },
  };
}

/**
 * The parts of the panel that only `?env=dev` shows (P1-4): where an answer belongs, and whether it
 * worked.
 * What the author opened or created is known to this page only and is gone after a reload.
 */
export default function devView({
  onChange, now = Date.now, fetchFn = (...args) => fetch(...args),
}) {
  /** By question: when the author opened its page, and that page's last change as known then. */
  const opened = new Map();
  /** By question: the link of the draft made for it. */
  const drafts = new Map();
  /** By question: the last advice the list gave, for a read that comes without it. */
  const kept = new Map();
  /** The questions whose advice box is open; it stays open when the row is drawn again. */
  const expanded = new Set();
  /** The questions whose suggested text is open; it stays open when the row is drawn again. */
  const unfolded = new Set();

  /**
   * A read without `suggestion` for an open row says nothing; `null` says that nothing fits and
   * replaces what was kept. Kept advice goes when the row is answered or no longer listed.
   */
  function keep(gaps) {
    const open = gaps.filter((gap) => gap.status === 'open');
    [...kept.keys()].filter((question) => !open.some((gap) => gap.question === question))
      .forEach((question) => kept.delete(question));
    [...unfolded, ...expanded].filter((question) => !open.some((gap) => gap.question === question))
      .forEach((question) => {
        unfolded.delete(question);
        expanded.delete(question);
      });
    open.filter((gap) => gap.suggestion !== undefined)
      .forEach((gap) => kept.set(gap.question, gap.suggestion));
  }
  const shown = (gap) => (gap.status === 'open' && gap.suggestion === undefined && kept.has(gap.question)
    ? { ...gap, suggestion: kept.get(gap.question) }
    : gap);

  const styles = el('link', { rel: 'stylesheet', href: new URL('./dev.css', import.meta.url).href });
  document.head.append(styles);
  document.getElementById('covered-title').textContent = 'Answered';
  const differences = differencesBlock({ fetchFn, now });
  // Hidden until the first list is drawn, or has failed: the list arrives later and would push a
  // block that is already there down. It sits where the sections are still hidden, so its arrival
  // moves nothing. Its styles are awaited too, a failed load included, for the same reason.
  document.querySelector('.toolbar').after(differences.block);
  let listed = false;
  let styled = false;
  const reveal = () => {
    if (listed && styled) differences.reveal();
  };
  const styledNow = () => {
    styled = true;
    reveal();
  };
  styles.addEventListener('load', styledNow);
  styles.addEventListener('error', styledNow);
  differences.start();
  const error = document.getElementById('error');
  const failed = () => {
    if (!error.hidden) {
      listed = true;
      reveal();
    }
  };
  new MutationObserver(failed).observe(error, { attributes: true, attributeFilter: ['hidden'] });
  failed();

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

  /** The suggested text behind a button: closed until opened, and open again after a redraw. */
  function suggestedText(gap, frame, id) {
    const { question } = gap;
    const regionId = `${id}-text`;
    const result = el('span', { class: 'muted', role: 'status' });
    const rows = suggestedRows(frame);
    const dl = el('dl', {}, ...rows.map(({ label, content }) => el(
      'div',
      { class: 'todo-row' },
      el('dt', {}, label),
      el('dd', {}, ...content),
    )));
    const region = el('div', {
      class: 'todo suggest', id: regionId, role: 'group', 'aria-label': `Suggested text: ${question}`,
    }, dl);
    const copies = el('div', { class: 'row-actions' });
    const copier = (label, action, target, payload, done) => {
      const button = el('button', {
        type: 'button', class: 'button secondary', 'data-action': action, 'aria-describedby': id,
      }, label);
      button.addEventListener('click', async () => {
        try {
          await toClipboard(payload);
          result.textContent = done;
        } catch {
          // A frame may not be allowed to use the clipboard.
          window.getSelection().selectAllChildren(dl.querySelector(target));
          result.textContent = 'The text is selected. Press Ctrl+C, or Cmd+C on a Mac, to copy it.';
        }
      });
      return button;
    };
    if (frame.row) {
      copies.append(copier('Copy row', 'copy-row', '.cells', { cells: frame.row.map(({ text }) => text) }, 'Copied the row. Fill in the blanks before you publish.'));
    } else if (['after-question', 'end-of-block'].includes(frame.place.kind)) {
      copies.append(
        copier('Copy question', 'copy-question', '.sug-question', { paragraphs: [frame.question] }, 'Copied the question.'),
        copier('Copy answer', 'copy-answer', '.sug-answer', { paragraphs: [frame.answer] }, 'Copied the answer. Fill in the blank before you publish.'),
      );
    } else {
      copies.append(copier('Copy text', 'copy-text', '.todo-row dd', { paragraphs: [frame.question, frame.answer] }, 'Copied the question and the answer. Fill in the blank before you publish.'));
    }
    copies.append(result);
    region.append(copies);

    const noun = frame.row ? 'row' : 'text';
    const show = `Suggest ${noun}`;
    const hide = `Hide suggested ${noun}`;
    const isOpen = unfolded.has(question);
    region.hidden = !isOpen;
    const toggle = el('button', {
      type: 'button', class: 'button secondary', 'data-action': 'suggest', 'aria-controls': regionId, 'aria-expanded': String(isOpen), 'aria-describedby': id,
    }, isOpen ? hide : show);
    toggle.addEventListener('click', () => {
      const opening = region.hidden;
      region.hidden = !opening;
      if (opening) unfolded.add(question);
      else unfolded.delete(question);
      toggle.setAttribute('aria-expanded', String(opening));
      toggle.textContent = opening ? hide : show;
    });
    return { toggle, region };
  }

  /**
   * The row's one line, which opens the box with the explanation: closed at first, and open again
   * after any redraw. It is a details element, so that the focus fallback of the list (the first
   * button or link) still lands on the row's buttons. A line with nothing behind it is plain text.
   */
  function advicePart(gap, line, rows, id) {
    if (!rows.length) return el('p', { class: 'fold-line' }, ...line);
    const { question } = gap;
    const sign = el('span', { class: 'fold-sign', 'aria-hidden': 'true' });
    const text = el('span', { class: 'fold-text' }, ...line);
    const toggle = el('summary', {
      class: 'fold-toggle',
      tabindex: '0',
      'data-action': 'fold',
      'aria-label': `${text.textContent}. Details for: ${question}`,
    }, sign, text);
    const fold = el('details', { class: 'fold', id: `${id}-details` }, toggle, todoBox(rows, `What to do: ${question}`));
    const sync = (isOpen) => {
      sign.textContent = isOpen ? '\u25BE' : '\u25B8';
      if (isOpen) expanded.add(question);
      else expanded.delete(question);
    };
    fold.open = expanded.has(question);
    sync(fold.open);
    // The browser also opens it by itself (find in page) and then fires toggle, not click.
    fold.addEventListener('toggle', () => sync(fold.open));
    // toggle comes after the click: a redraw in between must find the state already kept.
    toggle.addEventListener('click', () => sync(!fold.open));
    return fold;
  }

  function extendOpen(item, gap) {
    const { id } = item.querySelector('.question');
    const draft = drafts.get(gap.question);
    const start = opened.get(gap.question);
    const { changed } = gap.suggestion ?? {};
    const {
      line, rows, open, noDraft, copy, unsure, primaryDraft,
    } = advice(gap, draft, Boolean(start && changed && changed !== start.changed));
    item.append(advicePart(gap, line, rows, id));
    const wait = waiting(gap);
    if (wait) item.append(el('p', { class: 'waiting' }, wait));

    const actions = el('div', { class: 'row-actions' });
    const { canonicalUrl, kind } = gap.suggestion ?? {};
    const href = draft && !gap.suggestion?.noAnswer ? draft : editLink(canonicalUrl, kind);
    if (open && href) actions.append(openButton(gap, href, open, id, unsure));
    const create = item.querySelector('button');
    create.dataset.action = 'draft';
    if (primaryDraft) create.className = 'button accent';
    if (noDraft) create.remove();
    else actions.append(create);
    const { noAnswer, blank, frame } = gap.suggestion ?? {};
    const text = frame && !draft && !noAnswer && !blank ? suggestedText(gap, frame, id) : null;
    if (text) actions.append(text.toggle);
    else if (copy) actions.append(...copyButton(gap, item, id));
    item.append(actions);
    if (text) item.append(text.region);
  }

  function extendAnswered(item, { question, answeredBy = {} }) {
    opened.delete(question);
    drafts.delete(question);
    const line = item.querySelector('.covered-by');
    const sheet = answeredBy.kind === 'sheet';
    const href = sheet && editLink(answeredBy.canonicalUrl, 'sheet');
    const link = line.querySelector('a');
    if (link) link.textContent = shortTitle(link.textContent);
    // The public address of a sheet is raw data, so its link opens the sheet in da.live.
    const name = href ? newTabLink(href, answeredBy.title) : (link ?? el('bdi', {}, shortTitle(line.textContent)));
    line.remove();
    item.append(todoBox([{
      label: 'Answered by',
      content: [sheet ? 'Sheet ' : '', name, answeredBy.changed ? ` (changed ${at(answeredBy.changed)})` : ''],
    }], `Answered: ${question}`));
    const { id } = item.querySelector('.question');
    const button = el('button', {
      type: 'button', class: 'button quiet', 'data-action': 'copies', 'aria-describedby': id,
    }, 'Find copies');
    button.addEventListener('click', () => {
      const { pathname } = new URL(answeredBy.canonicalUrl);
      differences.check(pathname);
    });
    if (URL.canParse(answeredBy.canonicalUrl)) item.append(el('div', { class: 'row-actions' }, button));
  }

  return {
    /** Changes when a row must be drawn again although the list is the same. */
    signature(gaps) {
      keep(gaps);
      return gaps.map((gap) => [waiting(shown(gap)), drafts.get(gap.question)]);
    },
    summary(open, answered) {
      // Called by the same draw that puts the list on the page.
      listed = true;
      reveal();
      return `${open} open, ${answered} answered.`;
    },
    drafted(question, link) {
      drafts.set(question, link);
      onChange();
    },
    extend(item, gap) {
      const quiet = [];
      const meta = item.querySelector('.meta');
      meta.querySelector('.source').textContent = gap.source === 'report' ? 'Reported by an assistant' : 'A search found nothing';
      const current = shown(gap);
      if (gap.status === 'open' && gap.wordingOf) quiet.push(wordingLine(current));
      if (gap.alsoAsked?.length) quiet.push(el('p', { class: 'also muted' }, 'Other searches: ', ...list(gap.alsoAsked)));
      meta.after(...quiet);
      if (gap.status === 'open') extendOpen(item, current);
      else extendAnswered(item, gap);
    },
  };
}
