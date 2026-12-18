/*
 * Gallery block: a responsive image grid with a native <dialog> lightbox.
 *
 * Authored structure: one row per image, `picture | caption`. The caption cell is optional
 * and the picture may sit in either cell.
 * Output: ul > li > button (thumbnail). Clicking opens one shared <dialog> with the full-size
 * image (width 2000, loaded only on open), its caption and previous / next / close buttons.
 * Keyboard: Esc closes (native), ArrowLeft / ArrowRight navigate, Tab stays inside the dialog
 * (modal dialogs trap focus), and focus returns to the thumbnail of the image last shown.
 * Without JavaScript the authored pictures stay visible as they are.
 *
 * Variants (block classes):
 *   featured   the first image is shown large (2 columns, 2 rows)
 */

import { createOptimizedPicture } from '../../scripts/aem.js';
import { t } from '../../scripts/i18n.js';

const label = (text, fallback) => (text || fallback);

function buildLightbox(block, entries) {
  const dialog = document.createElement('dialog');
  dialog.className = 'gallery-lightbox';
  dialog.setAttribute('aria-label', t('gallery.label'));

  const frame = document.createElement('div');
  frame.className = 'gallery-frame';
  const figure = document.createElement('figure');
  const stage = document.createElement('div');
  stage.className = 'gallery-stage';
  const caption = document.createElement('figcaption');
  figure.append(stage, caption);

  const button = (cls, text) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `gallery-control ${cls}`;
    b.setAttribute('aria-label', text);
    return b;
  };
  const close = button('gallery-close', t('gallery.close'));
  const prev = button('gallery-prev', t('gallery.prev'));
  const next = button('gallery-next', t('gallery.next'));
  const count = document.createElement('p');
  count.className = 'gallery-count';
  count.setAttribute('aria-live', 'polite');

  frame.append(figure, prev, next, close, count);
  dialog.append(frame);
  block.append(dialog);

  let current = 0;
  const show = (index) => {
    current = (index + entries.length) % entries.length;
    const { src, alt, text } = entries[current];
    // the full-size picture is only requested now
    const picture = createOptimizedPicture(src, alt, true, [{ width: '2000' }]);
    stage.replaceChildren(picture);
    caption.textContent = text;
    caption.hidden = !text;
    count.textContent = `${current + 1} / ${entries.length}`;
    const single = entries.length < 2;
    prev.hidden = single;
    next.hidden = single;
  };

  prev.addEventListener('click', () => show(current - 1));
  next.addEventListener('click', () => show(current + 1));
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog || e.target === frame) dialog.close();
  });
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); show(current - 1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); show(current + 1); }
  });
  let startX = null;
  dialog.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; }, { passive: true });
  dialog.addEventListener('touchend', (e) => {
    if (startX === null) return;
    const dx = e.changedTouches[0].clientX - startX;
    startX = null;
    if (Math.abs(dx) > 50) show(current + (dx < 0 ? 1 : -1));
  }, { passive: true });
  dialog.addEventListener('close', () => {
    stage.replaceChildren();
    entries[current].trigger.focus();
  });

  return {
    open(index) {
      show(index);
      dialog.showModal();
      close.focus();
    },
  };
}

export default function decorate(block) {
  const ul = document.createElement('ul');
  const entries = [];

  [...block.children].forEach((row) => {
    const cells = [...row.children];
    const pictureCell = cells.find((cell) => cell.querySelector('picture, img'));
    const img = pictureCell?.querySelector('img');
    if (!img) return;
    const captionCell = cells.find((cell) => cell !== pictureCell && cell.textContent.trim());
    const text = captionCell ? captionCell.textContent.trim().replace(/\s+/g, ' ') : '';
    const index = entries.length;

    const li = document.createElement('li');
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'gallery-item';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-label', t('gallery.enlarge', { label: label(text || img.alt, t('gallery.image', { n: index + 1 })) }));
    const picture = createOptimizedPicture(img.src, img.alt, false, [{ width: '750' }]);
    const thumb = picture.querySelector('img');
    thumb.width = 750;
    thumb.height = 500;
    thumb.addEventListener('error', () => li.classList.add('is-broken'));
    trigger.append(picture);
    li.append(trigger);
    ul.append(li);
    entries.push({
      src: img.src, alt: img.alt, text, trigger,
    });
    trigger.addEventListener('click', () => block.lightbox.open(index));
  });

  if (!entries.length) {
    block.replaceChildren(document.createComment(' gallery: add rows with a picture in the first cell '));
    block.parentElement.hidden = true;
    return;
  }

  block.replaceChildren(ul);
  block.lightbox = buildLightbox(block, entries);
}
