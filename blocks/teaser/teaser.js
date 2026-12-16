/*
 * Teaser block: a call-to-action banner.
 *
 * Authored structure: ONE row, ONE cell, containing in any order
 *   - a heading (h2)
 *   - a short paragraph
 *   - one or two links (bold = primary, italic = secondary, both = accent button)
 *   - an optional picture, used as the banner background
 *
 * Variants (block classes):
 *   dark   (default) deep teal background, light text
 *   light  sand background, dark text
 */

import { createOptimizedPicture } from '../../scripts/aem.js';

export default function decorate(block) {
  const media = document.createElement('div');
  media.className = 'teaser-media';
  const content = document.createElement('div');
  content.className = 'teaser-content';

  let picture;
  [...block.querySelectorAll(':scope > div > div')].forEach((cell) => {
    [...cell.children].forEach((el) => {
      const pic = el.matches('picture, img') ? el : el.querySelector('picture, img');
      if (!picture && pic && !el.textContent.trim()) picture = pic;
      else content.append(el);
    });
  });

  if (picture) {
    const img = picture.matches('img') ? picture : picture.querySelector('img');
    if (img) {
      const optimized = createOptimizedPicture(img.src, '', false, [
        { media: '(min-width: 900px)', width: '2000' },
        { width: '900' },
      ]);
      const newImg = optimized.querySelector('img');
      newImg.width = 2000;
      newImg.height = 800;
      // decorative: the headline carries the message
      newImg.setAttribute('role', 'presentation');
      newImg.addEventListener('error', () => media.remove());
      media.append(optimized);
    }
  }

  if (!block.classList.contains('light')) block.classList.add('dark');
  if (media.children.length) {
    block.classList.add('teaser-has-image');
    block.replaceChildren(media, content);
  } else {
    block.replaceChildren(content);
  }
}
