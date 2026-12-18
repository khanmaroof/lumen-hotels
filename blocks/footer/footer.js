/*
 * Footer block. Loads the footer fragment (`/footer`, `/de/footer` or `/fr/footer` by language,
 * or the `footer` metadata value, used as authored).
 *
 * Authored structure (sections, in this order):
 *   1..n-1. columns: brand blurb first, then link lists and a contact column.
 *           Each section is one column on desktop (2 to 4 columns work best).
 *   n.      legal: small legal links and the copyright line (always the last section)
 *
 * Variants: none. With a single section, it is shown as the legal row.
 */

import { getMetadata } from '../../scripts/aem.js';
import { loadFragment } from '../fragment/fragment.js';
import { localePrefix } from '../../scripts/i18n.js';

/**
 * loads and decorates the footer
 * @param {Element} block The footer block element
 */
export default async function decorate(block) {
  // load footer as fragment
  const footerMeta = getMetadata('footer');
  const footerPath = footerMeta ? new URL(footerMeta, window.location).pathname : `${localePrefix()}/footer`;
  const fragment = await loadFragment(footerPath);

  // decorate footer DOM
  block.textContent = '';
  const footer = document.createElement('div');
  if (fragment) {
    while (fragment.firstElementChild) footer.append(fragment.firstElementChild);
  }

  const sections = [...footer.children];
  const legal = sections.pop();
  const columns = document.createElement('div');
  columns.className = 'footer-columns';
  sections.forEach((section, i) => {
    section.classList.add('footer-col');
    if (i === 0) section.classList.add('footer-brand');
    columns.append(section);
  });
  if (legal) legal.classList.add('footer-legal');
  footer.replaceChildren(...[sections.length ? columns : null, legal].filter(Boolean));

  block.append(footer);
}
