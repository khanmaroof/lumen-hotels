import { SITE_ORIGIN } from './config.js';

const time = (value) => Date.parse(value) || 0;
const newest = (a, b) => time(b.lastSeen) - time(a.lastSeen);

export const sortGaps = (gaps, order) => [...gaps].sort(order === 'asked'
  ? (a, b) => b.count - a.count || newest(a, b)
  : newest);

/** Creates an element. Children that are strings become text nodes, never markup. */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([name, value]) => node.setAttribute(name, value));
  node.append(...children);
  return node;
}

export function newTabLink(href, text) {
  return el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
}

/** The page that covers a question, linked only when it is on this site. */
function coveredBy({ canonicalUrl, title } = {}) {
  const label = String(title || canonicalUrl || '');
  const onSite = URL.canParse(canonicalUrl) && new URL(canonicalUrl).origin === SITE_ORIGIN;
  return el('p', { class: 'covered-by', dir: 'auto' }, onSite ? newTabLink(canonicalUrl, label) : label);
}

function lastAsked(value) {
  if (!time(value)) return 'unknown';
  const text = new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  return el('time', { datetime: value }, text);
}

export function gapItem(gap, index, { canDraft, onDraft, extend = undefined }) {
  const id = `question-${gap.status}-${index}`;
  const item = el(
    'li',
    { class: 'gap', tabindex: '-1', 'data-question': gap.question },
    el('p', { class: 'question', id, dir: 'auto' }, gap.question),
    el(
      'p',
      { class: 'meta' },
      el('span', {}, `Asked ${Number(gap.count) === 1 ? 'once' : `${Number(gap.count)} times`}`),
      el('span', {}, 'Last asked ', lastAsked(gap.lastSeen)),
      el('span', { class: 'source' }, gap.source === 'report' ? 'Agent reported' : 'Search found nothing'),
    ),
  );
  if (gap.status === 'answered') {
    item.append(coveredBy(gap.answeredBy ?? {}));
    extend?.(item, gap);
    return item;
  }
  const button = el('button', { type: 'button', class: 'button secondary', 'aria-describedby': id }, 'Create draft');
  button.disabled = !canDraft;
  button.addEventListener('click', () => onDraft(gap));
  item.append(button);
  extend?.(item, gap);
  return item;
}
