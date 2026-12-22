/*
 * Header block. Loads the nav fragment (`/nav`, `/de/nav` or `/fr/nav` by language, or the
 * `nav` metadata value, used as authored).
 * A language switcher (links to the same page in the other languages) is added after the nav list.
 *
 * Authored structure (three sections, in this order):
 *   1. brand: a link, or plain text, e.g. "Lumen Hotels"
 *   2. nav list: a bulleted list; nested bulleted lists become dropdowns
 *   3. tools (optional): a bold link, e.g. **[Book](/book)**, shown as the "Book" call to action
 *      (any search icon from older navs is ignored)
 *
 * Variants: none. Missing sections are skipped.
 */

import { getMetadata } from '../../scripts/aem.js';
import {
  LOCALES, getLocale, localePrefix, localizePath, findTranslations, t,
} from '../../scripts/i18n.js';
import { fetchIndex } from '../../scripts/listing.js';
import { loadFragment } from '../fragment/fragment.js';

// media query match that indicates mobile/tablet width
const isDesktop = window.matchMedia('(min-width: 1200px)');

/**
 * Closes the open nav dropdown (desktop) or the nav menu (mobile) on Escape
 * @param {KeyboardEvent} e keydown event
 */
function closeOnEscape(e) {
  if (e.code === 'Escape') {
    const nav = document.getElementById('nav');
    const navSections = nav.querySelector('.nav-sections');
    if (!navSections) return;
    const navSectionExpanded = navSections.querySelector('[aria-expanded="true"]');
    if (navSectionExpanded && isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleAllNavSections(navSections);
      navSectionExpanded.focus();
    } else if (!isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleMenu(nav, navSections);
      nav.querySelector('button').focus();
    }
  }
}

/**
 * Closes the open nav dropdown (desktop) or the nav menu (mobile) when focus leaves the nav
 * @param {FocusEvent} e focusout event
 */
function closeOnFocusLost(e) {
  const nav = e.currentTarget;
  if (!nav.contains(e.relatedTarget)) {
    const navSections = nav.querySelector('.nav-sections');
    if (!navSections) return;
    const navSectionExpanded = navSections.querySelector('[aria-expanded="true"]');
    if (navSectionExpanded && isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleAllNavSections(navSections, false);
    } else if (!isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleMenu(nav, navSections, false);
    }
  }
}

/**
 * Toggles all nav sections
 * @param {Element} sections The container element
 * @param {Boolean|string} expanded Whether the element should be expanded or collapsed
 */
function toggleAllNavSections(sections, expanded = false) {
  if (!sections) return;
  sections.querySelectorAll('.nav-drop > button').forEach((button) => {
    button.setAttribute('aria-expanded', expanded);
  });
}

/**
 * Toggles the entire nav
 * @param {Element} nav The container element
 * @param {Element} navSections The nav sections within the container element
 * @param {*} forceExpanded Optional param to force nav expand behavior when not null
 */
function toggleMenu(nav, navSections, forceExpanded = null) {
  const expanded = forceExpanded !== null ? !forceExpanded : nav.getAttribute('aria-expanded') === 'true';
  const button = nav.querySelector('.nav-hamburger button');
  document.body.style.overflowY = (expanded || isDesktop.matches) ? '' : 'hidden';
  // the desktop nav is always expanded, so aria-expanded only applies to the mobile menu
  if (isDesktop.matches) nav.removeAttribute('aria-expanded');
  else nav.setAttribute('aria-expanded', expanded ? 'false' : 'true');
  toggleAllNavSections(navSections, expanded || isDesktop.matches ? 'false' : 'true');
  button.setAttribute('aria-label', t(expanded ? 'nav.open' : 'nav.close'));
  button.setAttribute('aria-expanded', expanded ? 'false' : 'true');

  // enable menu collapse on escape keypress
  if (!expanded || isDesktop.matches) {
    // collapse menu on escape press
    window.addEventListener('keydown', closeOnEscape);
    // collapse menu on focus lost
    nav.addEventListener('focusout', closeOnFocusLost);
  } else {
    window.removeEventListener('keydown', closeOnEscape);
    nav.removeEventListener('focusout', closeOnFocusLost);
  }
}

/**
 * Builds the language switcher: one link per language, to the same page in that language when
 * it exists, otherwise to the home page of that language. The links start at the home pages and
 * are upgraded once the query index (shared with the listings, cached) has arrived.
 * Desktop shows a globe button that opens the list; the mobile menu shows the list as a row.
 * @returns {Element} The switcher container
 */
function buildLanguageSwitcher() {
  const current = getLocale();
  const wrapper = document.createElement('div');
  wrapper.className = 'nav-lang';
  const lang = document.createElement('nav');
  lang.setAttribute('aria-label', t('lang.label'));
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nav-lang-button';
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'nav-lang-list');
  button.setAttribute('aria-label', `${t('lang.label')}: ${LOCALES.find(({ code }) => code === current).label} (${current.toUpperCase()})`);
  button.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/>
    </svg><span>${current.toUpperCase()}</span>`;
  const ul = document.createElement('ul');
  ul.id = 'nav-lang-list';
  ul.className = 'nav-lang-list';
  const links = LOCALES.map(({ code, label }) => {
    const li = document.createElement('li');
    const a = document.createElement('a');
    // the current language links to this page, the others start at their home page
    a.href = code === current ? window.location.pathname : localizePath('/', code);
    a.className = 'nav-lang-link';
    a.lang = code;
    a.hreflang = code;
    a.textContent = label;
    if (code === current) a.setAttribute('aria-current', 'true');
    li.append(a);
    ul.append(li);
    return { code, a };
  });
  lang.append(button, ul);
  wrapper.append(lang);

  const toggle = (expanded) => button.setAttribute('aria-expanded', expanded);
  button.addEventListener('click', () => toggle(button.getAttribute('aria-expanded') !== 'true'));
  wrapper.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && button.getAttribute('aria-expanded') === 'true') {
      toggle(false);
      button.focus();
    }
  });
  wrapper.addEventListener('focusout', (e) => {
    if (e.relatedTarget && !wrapper.contains(e.relatedTarget)) toggle(false);
  });
  document.addEventListener('click', (e) => {
    if (!wrapper.contains(e.target)) toggle(false);
  });

  fetchIndex().then((rows) => {
    const found = findTranslations(rows, window.location.pathname);
    links.forEach(({ code, a }) => {
      if (code !== current && found[code]) a.href = found[code];
    });
  }).catch(() => { /* the links keep pointing at the language home pages */ });
  return wrapper;
}

/**
 * loads and decorates the header, mainly the nav
 * @param {Element} block The header block element
 */
export default async function decorate(block) {
  // load nav as fragment
  const navMeta = getMetadata('nav');
  const navPath = navMeta ? new URL(navMeta, window.location).pathname : `${localePrefix()}/nav`;
  const fragment = await loadFragment(navPath);

  // decorate nav DOM
  block.textContent = '';
  const nav = document.createElement('nav');
  nav.id = 'nav';
  while (fragment.firstElementChild) nav.append(fragment.firstElementChild);

  const classes = ['brand', 'sections', 'tools'];
  classes.forEach((c, i) => {
    const section = nav.children[i];
    if (section) section.classList.add(`nav-${c}`);
  });

  nav.setAttribute('aria-label', t('nav.main'));

  // the brand is plain text or a link, never a button
  const navBrand = nav.querySelector('.nav-brand');
  const brandLink = navBrand && navBrand.querySelector('.button');
  if (brandLink) {
    brandLink.className = '';
    const brandWrapper = brandLink.closest('.button-wrapper, .button-container');
    if (brandWrapper) brandWrapper.className = '';
  }

  // tools: keep the trailing call-to-action button, drop icon-only paragraphs (old search icon)
  const navTools = nav.querySelector('.nav-tools');
  if (navTools) {
    navTools.querySelectorAll('p').forEach((p) => {
      if (!p.textContent.trim() && !p.querySelector('a')) p.remove();
    });
    navTools.querySelectorAll('a.button').forEach((a) => a.classList.add('nav-cta'));
  }

  // mark the link of the current page
  nav.querySelectorAll('a[href]').forEach((a) => {
    try {
      const url = new URL(a.href);
      if (url.origin === window.location.origin && url.pathname === window.location.pathname
        && url.pathname !== '/' && !a.classList.contains('nav-cta')) {
        a.setAttribute('aria-current', 'page');
      }
    } catch (e) {
      // ignore malformed links
    }
  });

  const navSections = nav.querySelector('.nav-sections');
  if (navSections) {
    navSections.querySelectorAll(':scope .default-content-wrapper > ul > li').forEach((navSection) => {
      // authored links arrive as <li><p><a>: unwrap so the link, not the paragraph, is the item
      const lone = navSection.querySelector(':scope > p:only-of-type');
      if (lone && lone.children.length === 1 && lone.firstElementChild.tagName === 'A'
        && !navSection.querySelector(':scope > ul')) {
        lone.replaceWith(lone.firstElementChild);
      }
      const subList = navSection.querySelector(':scope > ul');
      if (!subList) return;
      navSection.classList.add('nav-drop');
      // wrap the dropdown label in a button so it is announced as expandable
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-expanded', false);
      [...navSection.childNodes].forEach((node) => {
        if (node !== subList) button.append(node);
      });
      navSection.prepend(button);
      button.addEventListener('click', () => {
        const expanded = button.getAttribute('aria-expanded') === 'true';
        if (isDesktop.matches) {
          button.focus();
          toggleAllNavSections(navSections);
        }
        button.setAttribute('aria-expanded', !expanded);
      });
    });
  }

  // language switcher, between the nav list and the Book button
  const switcher = buildLanguageSwitcher();
  // only one dropdown is open at a time
  switcher.querySelector('button').addEventListener('click', () => {
    if (isDesktop.matches) toggleAllNavSections(navSections);
  });
  if (navTools) navTools.before(switcher);
  else nav.append(switcher);

  // hamburger for mobile
  const hamburger = document.createElement('div');
  hamburger.classList.add('nav-hamburger');
  hamburger.innerHTML = `<button type="button" aria-controls="nav" aria-label="${t('nav.open')}" aria-expanded="false">
      <span class="nav-hamburger-icon"></span>
    </button>`;
  hamburger.addEventListener('click', () => toggleMenu(nav, navSections));
  nav.prepend(hamburger);
  nav.setAttribute('aria-expanded', 'false');
  // prevent mobile nav behavior on window resize
  toggleMenu(nav, navSections, isDesktop.matches);
  isDesktop.addEventListener('change', () => toggleMenu(nav, navSections, isDesktop.matches));

  const navWrapper = document.createElement('div');
  navWrapper.className = 'nav-wrapper';
  navWrapper.append(nav);
  block.append(navWrapper);
}
