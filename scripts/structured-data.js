/*
 * Structured data (schema.org JSON-LD), built from what the page already shows: nothing is
 * invented, a type is only added when its source is on the page.
 *   home                       Organization
 *   .faq block                 FAQPage (summary = question, answer text = answer)
 *   /locations/ page + facts   Hotel (name, description, image, address, phone, email)
 *                              from the .location-facts block
 *   .offer-details section     Offer (name, description, image, price of `.offer-price`)
 * Works for every language: paths are read without the locale prefix, FAQPage gets
 * `inLanguage`, and prices are read with the separators of the page language (1.299 EUR, 1 299 €).
 * Runs after the blocks are loaded, so it reads the decorated DOM.
 */

import { getLocale, stripLocale } from './i18n.js';

const SITE_NAME = 'Lumen Hotels';
const CURRENCIES = {
  '€': 'EUR', $: 'USD', '£': 'GBP', EUR: 'EUR', USD: 'USD', GBP: 'GBP', CHF: 'CHF',
};
const AMOUNT = '\\d(?:[\\d.,\\s\\u00a0\\u202f]*\\d)?';
const PRICE_RE = new RegExp(`([€$£]|\\b(?:EUR|USD|GBP|CHF)\\b)\\s?(${AMOUNT})|(${AMOUNT})\\s?([€$£]|\\b(?:EUR|USD|GBP|CHF)\\b)`, 'i');

const meta = (name) => document.head.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.content || '';
const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

// translated location-facts labels (German, French) => the English keys used below
const FACT_ALIASES = {
  adresse: 'address',
  telefon: 'phone',
  téléphone: 'phone',
  'e-mail': 'email',
  courriel: 'email',
};

/**
 * Reads the facts of a location-facts block into a label -> value map (labels lower case).
 * @param {Element} block The location-facts block
 * @returns {Object<string, string>} facts
 */
function readFacts(block) {
  const facts = {};
  block.querySelectorAll('dt').forEach((dt) => {
    const label = text(dt).toLowerCase();
    facts[FACT_ALIASES[label] || label] = text(dt.nextElementSibling);
  });
  return facts;
}

/**
 * Turns a displayed amount into a plain decimal string: the last of `.` / `,` is the decimal
 * separator when it is not followed by exactly three digits; everything else is grouping.
 * @param {string} raw e.g. `1,299`, `1.299`, `1 299,50`, `89.50`
 * @returns {string} e.g. `1299`, `1299`, `1299.50`, `89.50`
 */
function parseAmount(raw) {
  const digits = raw.replace(/[\s\u00a0\u202f]/g, '');
  const last = Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','));
  if (last < 0) return digits;
  const tail = digits.slice(last + 1);
  // `1.299` / `1,299` is grouping, unless both separators occur (`1,299.50`)
  const mixed = digits.includes('.') && digits.includes(',');
  if (tail.length === 3 && !mixed) return digits.replace(/[.,]/g, '');
  return `${digits.slice(0, last).replace(/[.,]/g, '')}.${tail}`;
}

/**
 * Builds the JSON-LD objects for the current page.
 * @returns {object[]} schema.org objects
 */
export function buildStructuredData() {
  const path = stripLocale(window.location.pathname);
  const locale = getLocale();
  const url = document.head.querySelector('link[rel="canonical"]')?.href || window.location.href;
  const name = text(document.querySelector('main h1')) || meta('og:title');
  const description = meta('description');
  const image = meta('og:image');
  const items = [];

  if (path === '/') {
    items.push({
      '@type': 'Organization', name: SITE_NAME, url, ...(description && { description }),
    });
  }

  const faq = [...document.querySelectorAll('main .faq.block details')].map((details) => ({
    '@type': 'Question',
    name: text(details.querySelector('summary')),
    acceptedAnswer: { '@type': 'Answer', text: text(details.querySelector('.faq-answer-inner')) },
  })).filter((q) => q.name && q.acceptedAnswer.text);
  if (faq.length) items.push({ '@type': 'FAQPage', inLanguage: locale, mainEntity: faq });

  const factsBlock = document.querySelector('main .location-facts');
  if (factsBlock && path.startsWith('/locations/')) {
    const facts = readFacts(factsBlock);
    const hotel = {
      '@type': 'Hotel', name, url, ...(description && { description }), ...(image && { image }),
    };
    if (facts.address) hotel.address = { '@type': 'PostalAddress', streetAddress: facts.address };
    if (facts.phone) hotel.telephone = facts.phone;
    if (facts.email) hotel.email = facts.email;
    items.push(hotel);
  }

  const offerSection = document.querySelector('main .offer-details');
  if (offerSection) {
    const offer = {
      '@type': 'Offer',
      name,
      url,
      ...(description && { description }),
      ...(image && { image }),
      seller: { '@type': 'Organization', name: SITE_NAME },
    };
    const price = text(offerSection.querySelector('.offer-price')).match(PRICE_RE);
    if (price) {
      offer.price = parseAmount(price[2] || price[3]);
      offer.priceCurrency = CURRENCIES[(price[1] || price[4]).toUpperCase()];
    }
    items.push(offer);
  }
  return items;
}

/**
 * Adds one JSON-LD script to the head (none when the page has nothing to describe).
 */
export default function addStructuredData() {
  if (document.head.querySelector('script[type="application/ld+json"]')) return;
  const items = buildStructuredData();
  if (!items.length) return;
  const script = document.createElement('script');
  script.type = 'application/ld+json';
  script.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': items });
  document.head.append(script);
}
