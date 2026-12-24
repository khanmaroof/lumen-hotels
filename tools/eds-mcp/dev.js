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
 * "Same fact elsewhere": its own section after the lists, which the list never redraws, so what the
 * author typed and the result stay where they are while the list refreshes.
 */
function copiesSection({ fetchFn }) {
  const input = el('input', {
    id: 'copies-path', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'copies-hint',
  });
  const form = el(
    'form',
    { id: 'copies-form', novalidate: '' },
    el('label', { for: 'copies-path' }, 'Page or sheet you changed'),
    el('div', { class: 'name' }, input, el('button', { type: 'submit', class: 'button accent' }, 'Find copies')),
  );
  const status = el('p', { class: 'muted', role: 'status' });
  const result = el('div', { id: 'copies-result', tabindex: '-1' });
  const section = el(
    'section',
    { id: 'copies-section', 'aria-labelledby': 'copies-title' },
    el('h2', { id: 'copies-title', tabindex: '-1' }, 'Same fact elsewhere'),
    el('p', { id: 'copies-hint', class: 'muted' }, 'After you change hours or a price, see where else this site states it. Nothing is changed for you.'),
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

  const styles = el('link', { rel: 'stylesheet', href: new URL('./dev.css', import.meta.url).href });
  document.head.append(styles);
  document.getElementById('covered-title').textContent = 'Answered';
  const copies = copiesSection({ fetchFn });
  // Hidden until the first list is drawn, or has failed: the list arrives later and would push a
  // section that is already there down. The check stays usable when the list cannot be loaded.
  // Its styles are awaited too, a failed load included, for the same reason.
  copies.section.hidden = true;
  document.getElementById('covered-section').after(copies.section);
  let listed = false;
  let styled = false;
  const reveal = () => {
    copies.section.hidden = !(listed && styled);
  };
  const styledNow = () => {
    styled = true;
    reveal();
  };
  styles.addEventListener('load', styledNow);
  styles.addEventListener('error', styledNow);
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
    const { id } = item.querySelector('.question');
    const button = el('button', {
      type: 'button', class: 'button quiet', 'data-action': 'copies', 'aria-describedby': id,
    }, 'Find copies');
    button.addEventListener('click', () => {
      const { pathname } = new URL(answeredBy.canonicalUrl);
      copies.check(pathname);
    });
    if (URL.canParse(answeredBy.canonicalUrl)) item.append(el('div', { class: 'row-actions' }, button));
  }

  return {
    /** Changes when a row must be drawn again although the list is the same. */
    signature: (gaps) => gaps.map((gap) => [waiting(gap), drafts.get(gap.question)]),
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
      if (gap.alsoAsked?.length) {
        item.querySelector('.meta').after(el('p', { class: 'also muted' }, 'Also searched as: ', ...list(gap.alsoAsked)));
      }
      if (gap.status === 'open') extendOpen(item, gap);
      else extendAnswered(item, gap);
    },
  };
}
