/*
 * Location facts block: practical details of a hotel as a description list.
 *
 * Authored structure: one row per fact, `label | value` (Address, Phone, Email, Check-in,
 * Check-out, Spa hours, Breakfast, Airport, Parking ...). Values keep their text and links
 * (tel:, mailto:, maps); rows without a label or a value are skipped.
 * An optional row whose label is `map` and whose value holds a link becomes a "View on map"
 * button below the list. No map is embedded, which keeps the page fast and private.
 * Output: dl > div > dt + dd, then the optional p.location-facts-map.
 *
 * Variants: none.
 */

import { toClassName } from '../../scripts/aem.js';
import { t } from '../../scripts/i18n.js';

/**
 * Moves the content of a value cell into the dd. A single paragraph is unwrapped so the
 * value reads as inline text; several paragraphs stay as paragraphs.
 * @param {Element} cell The authored cell
 * @param {Element} dd The target
 */
function fillValue(cell, dd) {
  const paragraphs = [...cell.children].filter((el) => el.tagName === 'P');
  const onlyParagraphs = paragraphs.length === cell.children.length;
  if (paragraphs.length === 1 && onlyParagraphs && !cell.querySelector(':scope > :not(p)')) {
    dd.append(...paragraphs[0].childNodes);
  } else {
    dd.append(...cell.childNodes);
  }
}

export default function decorate(block) {
  const dl = document.createElement('dl');
  let mapLink;

  [...block.children].forEach((row) => {
    const [labelCell, valueCell] = [...row.children];
    const label = labelCell?.textContent.trim();
    if (!label || !valueCell || !(valueCell.textContent.trim() || valueCell.querySelector('a'))) return;

    if (!mapLink && toClassName(label) === 'map') {
      const link = valueCell.querySelector('a[href]');
      if (link) {
        mapLink = link;
        return;
      }
    }

    const item = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    fillValue(valueCell, dd);
    item.append(dt, dd);
    dl.append(item);
  });

  const out = [];
  if (dl.children.length) out.push(dl);
  if (mapLink) {
    const p = document.createElement('p');
    p.className = 'location-facts-map';
    const a = document.createElement('a');
    a.href = mapLink.href;
    a.className = 'button secondary';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.append(t('facts.map'));
    const hint = document.createElement('span');
    hint.className = 'location-facts-sr';
    hint.textContent = t('facts.newTab');
    a.append(hint);
    p.append(a);
    out.push(p);
  }
  block.replaceChildren(...out);
}
