/*
 * FAQ block: an accessible accordion built on native <details> / <summary>.
 *
 * Authored structure: one row per question, `question | answer`. The answer may hold several
 * paragraphs and lists. The question is plain text (a heading in the cell is fine, only its text
 * and id are used).
 * Output: details#id > summary > span, then details > .faq-answer > .faq-answer-inner.
 * No extra heading elements are created. Each question gets an id (its own id when the cell
 * holds a heading with one, otherwise derived from the text) so /page#question opens it.
 *
 * Variants (block classes):
 *   single   opening a question closes the others
 *
 * scripts.js also builds this block automatically from a section whose section-metadata
 * has the style `faq` and whose content is h2 + paragraph pairs.
 */

import { toClassName } from '../../scripts/aem.js';

/**
 * Moves the content of a cell into the target, unwrapping nothing.
 * @param {Element} cell The authored cell
 * @param {Element} target The element receiving the content
 */
function moveContent(cell, target) {
  // bare text from the backend is wrapped so spacing stays consistent
  const nodes = [...cell.childNodes];
  if (nodes.length && nodes.every((n) => n.nodeType === Node.TEXT_NODE)) {
    const p = document.createElement('p');
    p.textContent = cell.textContent.trim();
    target.append(p);
    return;
  }
  nodes.forEach((n) => target.append(n));
}

function openFromHash(block) {
  const id = decodeURIComponent(window.location.hash.slice(1));
  if (!id) return;
  const details = [...block.querySelectorAll('details')].find((d) => d.id === id);
  if (details) details.open = true;
}

export default function decorate(block) {
  const single = block.classList.contains('single');
  const used = new Set();
  const items = [];

  [...block.children].forEach((row) => {
    const [qCell, ...aCells] = [...row.children];
    const question = qCell?.textContent.trim().replace(/\s+/g, ' ');
    if (!question) return;

    const details = document.createElement('details');
    const heading = qCell.querySelector('h1, h2, h3, h4, h5, h6');
    let id = heading?.id || toClassName(question) || 'question';
    for (let n = 2; used.has(id); n += 1) id = `${toClassName(question) || 'question'}-${n}`;
    used.add(id);
    details.id = id;

    const summary = document.createElement('summary');
    const label = document.createElement('span');
    label.textContent = question;
    summary.append(label);

    const answer = document.createElement('div');
    answer.className = 'faq-answer';
    const inner = document.createElement('div');
    inner.className = 'faq-answer-inner';
    aCells.forEach((cell) => moveContent(cell, inner));
    answer.append(inner);

    details.append(summary, answer);
    items.push(details);
  });

  block.replaceChildren(...items);

  items.forEach((details) => {
    details.addEventListener('toggle', () => {
      if (!details.open) return;
      if (single) items.forEach((other) => { if (other !== details) other.open = false; });
      // the URL follows the open question so it can be shared; no scrolling happens
      window.history.replaceState(null, '', `#${encodeURIComponent(details.id)}`);
    });
  });

  openFromHash(block);
  window.addEventListener('hashchange', () => {
    openFromHash(block);
    const target = block.querySelector(':target');
    if (target) target.scrollIntoView();
  });
}
