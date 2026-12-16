/*
 * Structured data (schema.org JSON-LD), built from what the page already shows: nothing is
 * invented, a type is only added when its source is on the page.
 *   home                       Organization
 *   .faq block                 FAQPage (summary = question, answer text = answer)
 *   /locations/ page + facts   Hotel (name, description, image, address, phone, email)
 *                              from the .location-facts block
 *   .offer-details section     Offer (name, description, image, price of `.offer-price`)
 * Runs after the blocks are loaded, so it reads the decorated DOM.
 */

const SITE_NAME = 'Lumen Hotels';
const CURRENCIES = { '€': 'EUR', $: 'USD', '£': 'GBP' };

const meta = (name) => document.head.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.content || '';
const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

/**
 * Reads the facts of a location-facts block into a label -> value map (labels lower case).
 * @param {Element} block The location-facts block
 * @returns {Object<string, string>} facts
 */
function readFacts(block) {
  const facts = {};
  block.querySelectorAll('dt').forEach((dt) => {
    facts[text(dt).toLowerCase()] = text(dt.nextElementSibling);
  });
  return facts;
}

/**
 * Builds the JSON-LD objects for the current page.
 * @returns {object[]} schema.org objects
 */
export function buildStructuredData() {
  const url = document.head.querySelector('link[rel="canonical"]')?.href || window.location.href;
  const name = text(document.querySelector('main h1')) || meta('og:title');
  const description = meta('description');
  const image = meta('og:image');
  const items = [];

  if (window.location.pathname === '/') {
    items.push({
      '@type': 'Organization', name: SITE_NAME, url, ...(description && { description }),
    });
  }

  const faq = [...document.querySelectorAll('main .faq.block details')].map((details) => ({
    '@type': 'Question',
    name: text(details.querySelector('summary')),
    acceptedAnswer: { '@type': 'Answer', text: text(details.querySelector('.faq-answer-inner')) },
  })).filter((q) => q.name && q.acceptedAnswer.text);
  if (faq.length) items.push({ '@type': 'FAQPage', mainEntity: faq });

  const factsBlock = document.querySelector('main .location-facts');
  if (factsBlock && window.location.pathname.startsWith('/locations/')) {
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
    const price = text(offerSection.querySelector('.offer-price'))
      .match(/([€$£])\s?(\d[\d.,]*)|(\d[\d.,]*)\s?([€$£])/);
    if (price) {
      offer.price = (price[2] || price[3]).replace(/,(?=\d{3}\b)/g, '');
      offer.priceCurrency = CURRENCIES[price[1] || price[4]];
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
