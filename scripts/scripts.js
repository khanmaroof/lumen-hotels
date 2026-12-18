import {
  loadHeader,
  loadFooter,
  decorateIcons,
  decorateSections,
  decorateBlocks,
  decorateTemplateAndTheme,
  waitForFirstImage,
  loadSection,
  loadSections,
  loadCSS,
  buildBlock,
  readBlockConfig,
  toClassName,
} from './aem.js';
import {
  LOCALES, getLocale, findTranslations,
} from './i18n.js';

if (window.trustedTypes && window.trustedTypes.createPolicy) {
  const innerTT = window.trustedTypes.createPolicy('tt-inner', {
    createHTML: (s) => s, // avoid stack overflow
  });

  window.trustedTypes.createPolicy('default', {
    createHTML: (input, type, sink) => {
      let processedInput = input;
      if (/srcdoc\s*=/i.test(processedInput)) {
        const doc = new DOMParser().parseFromString(innerTT.createHTML(processedInput), 'text/html');
        doc.querySelectorAll('iframe[srcdoc]').forEach((el) => el.removeAttribute('srcdoc'));
        processedInput = doc.body.innerHTML;
      }
      if (sink.includes('createContextualFragment') || sink.includes('Document write')) {
        const doc = new DOMParser().parseFromString(innerTT.createHTML(processedInput), 'text/html');
        doc.querySelectorAll('script').forEach((el) => el.remove());
        processedInput = doc.body.innerHTML;
      }
      return processedInput;
    },
    createScriptURL: (input) => input,
    createScript: (input) => input,
  });
}

/**
 * Turns `/widgets/...` links into widget blocks.
 * @param {Element} main The container element
 */
function buildWidgetAutoBlocks(main) {
  const widgetLinks = [...main.querySelectorAll('a[href*="/widgets/"]')];
  widgetLinks.forEach((link) => {
    if (link.closest('.widget')) return;
    const newLink = link.cloneNode(true);
    const widgetBlock = buildBlock('widget', { elems: [newLink] });
    const p = link.closest('p');
    if (
      p
      && p.querySelectorAll('a').length === 1
      && p.querySelector('a') === link
      && p.textContent.trim() === link.textContent.trim()
    ) {
      p.replaceWith(widgetBlock);
    } else {
      link.replaceWith(widgetBlock);
    }
  });
}

const FAQ_ANSWER_TAGS = new Set(['P', 'UL', 'OL', 'BLOCKQUOTE', 'TABLE', 'PRE', 'H3', 'H4', 'H5', 'H6']);

/**
 * Tells whether a not yet decorated section is a FAQ section: the delivery pipeline already
 * turns a section-metadata `style | faq` into the class `faq` on the section div (seen in
 * `.plain.html`); a raw section-metadata block is read too, for content that was not processed.
 * Runs before decorateSectionMetadata.
 * @param {Element} section The section (a plain div child of main)
 * @returns {boolean} True for FAQ sections
 */
function isFaqSection(section) {
  if (section.classList.contains('faq')) return true;
  const meta = section.querySelector(':scope > .section-metadata');
  if (!meta) return false;
  return [...meta.children].some((row) => {
    const [key, value] = [...row.children];
    return key && value
      && toClassName(key.textContent) === 'style'
      && value.textContent.split(',').some((style) => toClassName(style) === 'faq');
  });
}

/**
 * Turns FAQ sections into a `faq` block. In a section with the style `faq`, every h2 (the
 * question) plus the p / ul / ol siblings after it (the answer) up to the next h2 becomes one
 * row of the block. Everything above the first h2 (h1, intro) and everything after the last
 * answer (including the section-metadata) stays where it is; elements are moved, never copied
 * or rewritten, so text and order are kept.
 * @param {Element} main The container element
 */
function buildFaqAutoBlocks(main) {
  main.querySelectorAll(':scope > div').forEach((section) => {
    if (!isFaqSection(section) || section.querySelector(':scope > .faq')) return;
    const children = [...section.children];
    let i = children.findIndex((el) => el.tagName === 'H2');
    if (i < 0) return;
    const rows = [];
    while (i < children.length && children[i].tagName === 'H2') {
      const question = children[i];
      const answer = [];
      i += 1;
      while (i < children.length && FAQ_ANSWER_TAGS.has(children[i].tagName)) {
        answer.push(children[i]);
        i += 1;
      }
      rows.push([question, { elems: answer }]);
    }
    const block = buildBlock('faq', rows);
    section.insertBefore(block, children[i] || null);
  });
}

/**
 * Builds all synthetic blocks in a container element.
 * @param {Element} main The container element
 */
function buildAutoBlocks(main) {
  try {
    // auto load `*/fragments/*` references
    const fragments = [...main.querySelectorAll('a[href*="/fragments/"]')].filter((f) => !f.closest('.fragment'));
    if (fragments.length > 0) {
      // eslint-disable-next-line import/no-cycle
      import('../blocks/fragment/fragment.js').then(({ loadFragment }) => {
        fragments.forEach(async (fragment) => {
          try {
            const { pathname } = new URL(fragment.href);
            const frag = await loadFragment(pathname);
            fragment.parentElement.replaceWith(...frag.children);
          } catch (error) {
            // eslint-disable-next-line no-console
            console.error('Fragment loading failed', error);
          }
        });
      });
    }
    buildFaqAutoBlocks(main);
    buildWidgetAutoBlocks(main);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Auto Blocking failed', error);
  }
}

/**
 * Decorates formatted links to style them as buttons.
 * @param {HTMLElement} main The main container element
 */
function decorateButtons(main) {
  main.querySelectorAll('p a[href]').forEach((a) => {
    a.title = a.title || a.textContent;
    const p = a.closest('p');
    const text = a.textContent.trim();

    // quick structural checks
    if (a.querySelector('img') || p.textContent.trim() !== text) return;

    // skip URL display links
    try {
      if (new URL(a.href).href === new URL(text, window.location).href) return;
    } catch { /* continue */ }

    // require authored formatting for buttonization
    const strong = a.closest('strong');
    const em = a.closest('em');
    if (!strong && !em) return;

    p.className = 'button-wrapper';
    a.className = 'button';
    if (strong && em) { // high-impact call-to-action
      a.classList.add('accent');
      const outer = strong.contains(em) ? strong : em;
      outer.replaceWith(a);
    } else if (strong) {
      a.classList.add('primary');
      strong.replaceWith(a);
    } else {
      a.classList.add('secondary');
      em.replaceWith(a);
    }
  });
}

/**
 * Applies `section-metadata` blocks to their section: every comma separated value of the
 * `style` row becomes a class (`Light, Narrow` => `.light.narrow`), other rows become
 * `data-*` attributes. The metadata block itself is removed from the DOM.
 * @param {Element} main The container element
 */
function decorateSectionMetadata(main) {
  main.querySelectorAll('.section > div > .section-metadata').forEach((meta) => {
    const section = meta.closest('.section');
    const config = readBlockConfig(meta);
    Object.keys(config).forEach((key) => {
      const value = [].concat(config[key]).join(',');
      if (key === 'style') {
        value.split(',').map((style) => toClassName(style.trim())).filter(Boolean)
          .forEach((style) => section.classList.add(style));
      } else {
        section.dataset[key.replace(/-([a-z])/g, (m, c) => c.toUpperCase())] = value;
      }
    });
    const wrapper = meta.parentElement;
    meta.remove();
    if (!wrapper.children.length) wrapper.remove();
  });
}

const CURRENCY_RE = /[€$£]\s?\d|\d[\d.,]*\s?[€$£]|\b(?:eur|usd|gbp|chf)\s?\d|\d[\d.,]*\s?(?:eur|usd|gbp|chf|euros?|dollars?|pounds?)\b|\beuros?\s?\d/i;
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?'
  + '|jan(?:uar)?|jänner|februar|märz|maerz|mai|juni|juli|okt(?:ober)?|dez(?:ember)?'
  + '|janvier|févr(?:ier)?|mars|avr(?:il)?|juin|juil(?:let)?|août|sept(?:embre)?|octobre|novembre|décembre)';
const DATE_RE = new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th|er)?\\.?\\s+${MONTH}\\b|\\b${MONTH}\\.?\\s+\\d{1,4}\\b|\\b\\d{1,2}[./-]\\d{1,2}[./-]\\d{2,4}\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b`, 'i');
const VALIDITY_RE = /\bvalid(?:ity)?\b|\bexpires?\b|\b(?:until|till|through|thru|from|to|between)\b|\bg(?:ü|ue)ltig|\b(?:bis|vom|ab|zwischen)\b|\bvalables?\b|\b(?:jusqu|du|au|entre)\b/i;

/**
 * Marks the price and validity sentences of `.section.offer-details` sections so CSS can
 * style them without relying on their position: `offer-price` is the first paragraph with a
 * currency amount, `offer-valid` the first other paragraph that states a validity period.
 * The text is only classified, never changed, so rewording the sentences keeps working.
 * @param {Element} main The container element
 */
function decorateOfferDetails(main) {
  main.querySelectorAll('.section.offer-details').forEach((section) => {
    const paragraphs = [...section.querySelectorAll('.default-content-wrapper > p')]
      .filter((p) => p.textContent.trim() && !p.querySelector('picture, img'));
    const isValidity = (p) => /\bvalid(?:ity)?\b|\bexpires?\b|\bg(?:ü|ue)ltig|\bvalables?\b/i.test(p.textContent)
      || (DATE_RE.test(p.textContent) && VALIDITY_RE.test(p.textContent));
    const priced = paragraphs.filter((p) => CURRENCY_RE.test(p.textContent));
    // a sentence that is clearly about validity only wins when nothing else has a price
    const price = priced.find((p) => !isValidity(p)) || priced[0];
    if (price) price.classList.add('offer-price');
    const valid = paragraphs.find((p) => p !== price && isValidity(p));
    if (valid) valid.classList.add('offer-valid');
  });
}

/**
 * Decorates the main element.
 * @param {Element} main The main element
 */
// eslint-disable-next-line import/prefer-default-export
export function decorateMain(main) {
  decorateIcons(main);
  buildAutoBlocks(main);
  decorateSections(main);
  decorateSectionMetadata(main);
  decorateOfferDetails(main);
  decorateBlocks(main);
  decorateButtons(main);
}

/**
 * Loads everything needed to get to LCP.
 * @param {Element} doc The container element
 */
async function loadEager(doc) {
  document.documentElement.lang = getLocale();
  decorateTemplateAndTheme();
  const main = doc.querySelector('main');
  if (main) {
    decorateMain(main);
    document.body.classList.add('appear');
    await loadSection(main.querySelector('.section'), waitForFirstImage);
  }
}

/**
 * Adds `<link rel="alternate" hreflang>` for the languages the current page exists in, plus
 * `x-default` (English). Reads the query index once (shared with the listings), after LCP;
 * pages with `robots: noindex` and pages without a translation get nothing.
 */
async function addHreflang() {
  if (/noindex/i.test(document.head.querySelector('meta[name="robots"]')?.content || '')) return;
  const { fetchIndex } = await import('./listing.js');
  const found = findTranslations(await fetchIndex(), window.location.pathname);
  if (Object.keys(found).length < 2) return;
  const canonical = document.head.querySelector('link[rel="canonical"]')?.href;
  const origin = canonical ? new URL(canonical).origin : window.location.origin;
  const add = (hreflang, path) => {
    const link = document.createElement('link');
    link.rel = 'alternate';
    link.hreflang = hreflang;
    link.href = `${origin}${path}`;
    document.head.append(link);
  };
  LOCALES.forEach(({ code }) => { if (found[code]) add(code, found[code]); });
  if (found.en) add('x-default', found.en);
}

/**
 * Loads everything that doesn't need to be delayed.
 * @param {Element} doc The container element
 */
async function loadLazy(doc) {
  loadHeader(doc.querySelector('body > header'));

  const main = doc.querySelector('main');
  await loadSections(main);

  const { hash } = window.location;
  const element = hash ? doc.getElementById(hash.substring(1)) : false;
  if (hash && element) element.scrollIntoView();

  loadFooter(doc.querySelector('body > footer'));

  addHreflang().catch(() => { /* hreflang is optional */ });
  import('./structured-data.js').then((m) => m.default()).catch(() => { /* structured data is optional */ });

  loadCSS(`${window.hlx.codeBasePath}/styles/lazy-styles.css`);
}

/**
 * Loads everything that happens a lot later,
 * without impacting the user experience.
 */
function loadDelayed() {
  import('./consent-check.js');
  // load anything that can be postponed to the latest here
}

async function loadPage() {
  await loadEager(document);
  await loadLazy(document);
  loadDelayed();
}

loadPage();
