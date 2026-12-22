/*
 * Shared listing helper for the offer-list, location-list and story-list blocks.
 *
 * Reads rows of `key | value` from the block (the first row may be only a path):
 *   path     (required) path prefix to list, e.g. /offers/
 *   limit    maximum number of cards
 *   sort     `lastModified` (newest first, default) or `title`
 *   index    query index to read, default /query-index.json
 *   exclude  comma separated path suffixes or fragments to leave out
 * Only pages of the current language are listed: the authored path is moved into the current
 * locale (`/offers/` on a German page lists `/de/offers/`), and rows of other locales are
 * dropped, so English lists never show /de or /fr pages. Fetches the index (paginated with
 * offset/limit, one cached promise per URL), drops `robots: noindex` rows, the index page
 * itself and the current page, and renders the same card language as the cards block. When
 * anything fails the block renders nothing visible, only a comment for authors.
 */

import { createOptimizedPicture, loadCSS, toClassName } from './aem.js';
import {
  getLocale, localeOf, localizePath, stripLocale,
} from './i18n.js';

const PAGE_SIZE = 500;
const MAX_PAGES = 20;
const cache = new Map();

/**
 * Fetches every row of a query index, following offset / limit pagination.
 * The promise is cached per URL so several lists on a page share one request.
 * @param {string} indexPath Path or URL of the index JSON
 * @returns {Promise<object[]>} The rows
 */
export function fetchIndex(indexPath = '/query-index.json') {
  const url = new URL(indexPath, window.location.origin);
  const key = url.href;
  if (!cache.has(key)) {
    const promise = (async () => {
      const rows = [];
      const seen = new Set();
      let offset = 0;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const pageUrl = new URL(key);
        pageUrl.searchParams.set('offset', offset);
        pageUrl.searchParams.set('limit', PAGE_SIZE);
        // eslint-disable-next-line no-await-in-loop
        const resp = await fetch(pageUrl);
        if (!resp.ok) throw new Error(`${pageUrl.pathname}: ${resp.status}`);
        // eslint-disable-next-line no-await-in-loop
        const json = await resp.json();
        const data = Array.isArray(json) ? json : json.data;
        if (!Array.isArray(data)) throw new Error(`${pageUrl.pathname}: no data array`);
        const fresh = data.filter((row) => {
          const id = row.path || JSON.stringify(row);
          if (seen.has(id)) return false;
          seen.add(id);
          return true;
        });
        rows.push(...fresh);
        const total = Number(json.total);
        offset += data.length;
        // stop when the server has no more, ignores paging, or everything has arrived
        if (!fresh.length || data.length < PAGE_SIZE || !(total > offset)) break;
      }
      return rows;
    })();
    // a failed request may be retried by the next list on the page
    promise.catch(() => cache.delete(key));
    cache.set(key, promise);
  }
  return cache.get(key);
}

const normalise = (path) => (path || '').split(/[?#]/)[0].replace(/\.html$/, '').replace(/\/+$/, '') || '/';

const toTime = (value) => {
  if (/^\d+$/.test(String(value))) {
    const n = Number(value);
    return n < 1e11 ? n * 1000 : n; // seconds or milliseconds
  }
  const t = Date.parse(value);
  return Number.isNaN(t) ? 0 : t;
};

/**
 * Reads the authored configuration rows of a listing block.
 * @param {Element} block The block
 * @returns {object} path, limit, sort, index, exclude (array)
 */
export function readListingConfig(block) {
  const config = {};
  [...block.children].forEach((row) => {
    const cells = [...row.children];
    if (!cells.length) return;
    const link = (cell) => cell.querySelector('a[href]');
    const text = (cell) => cell.textContent.trim();
    const valueOf = (cell) => {
      const a = link(cell);
      if (a && !text(cell).startsWith('/')) {
        try { return new URL(a.href).pathname; } catch { /* use text */ }
      }
      return text(cell);
    };
    if (cells.length === 1) {
      if (!config.path && valueOf(cells[0])) config.path = valueOf(cells[0]);
      return;
    }
    const key = toClassName(text(cells[0]));
    if (key && config[key] === undefined) config[key] = valueOf(cells[1]);
  });
  config.limit = parseInt(config.limit, 10) || 0;
  config.exclude = (config.exclude || '').split(',').map((e) => e.trim()).filter(Boolean);
  return config;
}

/**
 * Turns index rows into the items a list renders.
 * @param {object[]} rows Index rows
 * @param {object} config Configuration from readListingConfig
 * @returns {object[]} items: path, title, description, image, category
 */
export function selectItems(rows, config) {
  const locale = getLocale();
  // an authored path may already carry the prefix (/de/offers/) or not (/offers/)
  const prefix = `${normalise(localizePath(stripLocale(config.path), locale))}/`.replace(/^\/\/$/, '/');
  const here = normalise(window.location.pathname);
  const items = rows
    .filter((row) => row && typeof row.path === 'string')
    .filter((row) => {
      const path = normalise(row.path);
      return localeOf(path) === locale && path.startsWith(prefix) && path !== here;
    })
    .filter((row) => !/noindex/i.test(row.robots || ''))
    .filter((row) => !config.exclude.some((e) => row.path.includes(e)))
    .map((row) => {
      let image = '';
      if (row.image) {
        try {
          // relative image URLs are relative to the indexed page
          image = new URL(row.image, new URL(row.path, window.location.origin)).href;
        } catch { /* no image */ }
      }
      return {
        path: row.path,
        // the index title has a site suffix ("Offer | Lumen Hotels"): cards show the page name only
        title: (row.title || '').replace(/\s+\|\s+[^|]+$/, '').trim()
          || normalise(row.path).split('/').pop().replace(/-/g, ' '),
        description: (row.description || '').trim(),
        image,
        category: (row.category || '').trim(),
        time: toTime(row.lastModified),
      };
    });
  if (/^title/i.test(config.sort || '')) {
    items.sort((a, b) => a.title.localeCompare(b.title));
  } else {
    items.sort((a, b) => b.time - a.time);
  }
  return config.limit > 0 ? items.slice(0, config.limit) : items;
}

/**
 * Builds the card grid.
 * @param {object[]} items Items from selectItems
 * @param {object} options label: call-to-action text, eyebrow: show the category
 * @returns {HTMLUListElement} The list
 */
function renderCards(items, { label, eyebrow }) {
  const ul = document.createElement('ul');
  items.forEach((item) => {
    const li = document.createElement('li');
    const media = document.createElement('div');
    media.className = 'listing-card-image';
    if (item.image) {
      const picture = createOptimizedPicture(item.image, '', false, [{ width: '750' }]);
      const img = picture.querySelector('img');
      img.width = 750;
      img.height = 500;
      img.addEventListener('error', () => media.classList.add('is-broken'));
      media.append(picture);
    }
    const body = document.createElement('div');
    body.className = 'listing-card-body';
    if (eyebrow && item.category) {
      const cat = document.createElement('p');
      cat.className = 'listing-card-eyebrow';
      cat.textContent = item.category;
      body.append(cat);
    }
    const h3 = document.createElement('h3');
    const a = document.createElement('a');
    a.href = item.path;
    a.textContent = item.title;
    h3.append(a);
    body.append(h3);
    if (item.description) {
      const p = document.createElement('p');
      p.className = 'listing-card-description';
      p.textContent = item.description;
      body.append(p);
    }
    const cta = document.createElement('span');
    cta.className = 'listing-card-cta';
    cta.setAttribute('aria-hidden', 'true');
    cta.textContent = label;
    body.append(cta);
    li.append(media, body);
    ul.append(li);
  });
  return ul;
}

/**
 * Decorates a listing block: configuration in, card grid out.
 * Renders nothing visible (only a comment for authors) when the path is missing, the index
 * cannot be loaded or no page matches.
 * @param {Element} block The block
 * @param {object} options label (call to action text), eyebrow (boolean)
 */
export default async function decorateListing(block, options) {
  const config = readListingConfig(block);
  const hide = (hint) => {
    block.replaceChildren(document.createComment(` ${block.dataset.blockName}: ${hint} `));
    block.parentElement.hidden = true;
  };
  if (!config.path) {
    hide('add a row with the path to list, for example /offers/');
    return;
  }
  try {
    const [rows] = await Promise.all([
      fetchIndex(config.index || '/query-index.json'),
      loadCSS(`${window.hlx.codeBasePath}/styles/listing.css`),
    ]);
    const items = selectItems(rows, config);
    if (!items.length) {
      hide(`no pages found under ${config.path}`);
      return;
    }
    block.replaceChildren(renderCards(items, options));
  } catch (e) {
    hide(`could not load the index (${e.message})`);
  }
}
