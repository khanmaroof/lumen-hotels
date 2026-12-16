/*
 * Hero block: full-bleed image, scrim and headline.
 *
 * Authored structure: ONE row, ONE cell, containing in any order
 *   - an optional picture
 *   - a heading (h1)
 *   - an optional paragraph (lead text)
 *   - an optional link or two (bold = primary, italic = secondary, both = accent button)
 *
 * Variants (block classes):
 *   (default)  ~70vh, text over the image, bottom left, on a dark scrim
 *   compact    ~40vh, for inner pages
 *   light      no overlay: text on sand next to the image (image on top on mobile)
 *
 * Without a picture, or when the image fails to load, a teal-to-ink gradient is shown.
 */

import { createOptimizedPicture } from '../../scripts/aem.js';

const BREAKPOINTS = [
  { media: '(min-width: 900px)', width: '2400' },
  { media: '(min-width: 600px)', width: '1600' },
  { width: '900' },
];

/**
 * Whether the block sits in the first section of the page (LCP candidate).
 * @param {Element} block The hero block
 * @returns {boolean}
 */
function isInFirstSection(block) {
  const section = block.closest('.section');
  return !!section && section === document.querySelector('main .section');
}

export default function decorate(block) {
  const media = document.createElement('div');
  media.className = 'hero-media';
  const content = document.createElement('div');
  content.className = 'hero-content';

  let picture;
  [...block.querySelectorAll(':scope > div > div')].forEach((cell) => {
    [...cell.children].forEach((el) => {
      const pic = el.matches('picture, img') ? el : el.querySelector('picture, img');
      // the first element that holds only an image becomes the background
      if (!picture && pic && !el.textContent.trim()) picture = pic;
      else content.append(el);
    });
  });

  if (picture) {
    const img = picture.matches('img') ? picture : picture.querySelector('img');
    if (img) {
      const eager = isInFirstSection(block);
      const optimized = createOptimizedPicture(img.src, img.alt, eager, BREAKPOINTS);
      const newImg = optimized.querySelector('img');
      // reserve the intrinsic ratio so nothing shifts while the image loads
      newImg.width = 2400;
      newImg.height = 1350;
      if (eager) newImg.setAttribute('fetchpriority', 'high');
      // a missing image falls back to the gradient instead of a broken icon
      const markBroken = () => block.classList.add('hero-no-image');
      newImg.addEventListener('error', markBroken);
      if (newImg.complete && newImg.naturalWidth === 0 && newImg.currentSrc) markBroken();
      media.append(optimized);
    }
  }
  if (!media.children.length) block.classList.add('hero-no-image');

  block.replaceChildren(media, content);
}
