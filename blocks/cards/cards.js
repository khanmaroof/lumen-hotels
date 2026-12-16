/*
 * Cards block.
 *
 * Authored structure: one row per card. Each row has an image cell (optional) and one or
 * more body cells with a heading, text and an optional link.
 *   | picture | ### Heading <br> Text <br> [Link](/path) |
 * Output: ul > li, with .cards-card-image and .cards-card-body per li.
 *
 * Variants (block classes):
 *   (default)  grid of 1 / 2 / 3 columns, 3:2 image, soft shadow
 *   offers     the whole card is clickable when its body has a link (first link is
 *              stretched over the card), with an arrow
 *   amenities  small, icon-like cards, 2 / 3 / 4 columns, no shadow
 *
 * A missing or broken image leaves a sand placeholder, so the layout never collapses.
 */

import { createOptimizedPicture } from '../../scripts/aem.js';

export default function decorate(block) {
  /* change to ul, li */
  const ul = document.createElement('ul');
  [...block.children].forEach((row) => {
    const li = document.createElement('li');
    while (row.firstElementChild) li.append(row.firstElementChild);
    [...li.children].forEach((div) => {
      if (div.children.length === 1 && div.querySelector('picture')) div.className = 'cards-card-image';
      else div.className = 'cards-card-body';
    });
    // drop cells authors left empty
    li.querySelectorAll(':scope > .cards-card-body').forEach((body) => {
      if (!body.textContent.trim() && !body.querySelector('img, picture')) body.remove();
    });
    if (li.children.length) ul.append(li);
  });
  ul.querySelectorAll('picture > img').forEach((img) => {
    const optimized = createOptimizedPicture(img.src, img.alt, false, [{ width: '750' }]);
    const newImg = optimized.querySelector('img');
    // width and height reserve the 3:2 ratio before the image arrives
    newImg.width = 750;
    newImg.height = 500;
    // a broken image shows the sand placeholder instead of the browser's broken icon
    const markBroken = () => newImg.closest('.cards-card-image')?.classList.add('is-broken');
    newImg.addEventListener('error', markBroken);
    img.closest('picture').replaceWith(optimized);
  });
  block.replaceChildren(ul);
}
