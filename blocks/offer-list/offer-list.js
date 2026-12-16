/*
 * Offer list block: cards for every offer page found in the query index.
 *
 * Authored structure: rows of `key | value`; the first row may be only a path.
 *   | /offers/ |
 *   | limit | 6 |   | sort | title |   | index | /my-index.json |   | exclude | draft, test |
 * Output: ul > li cards with image (3:2), title, description and a "View offer" label;
 * the whole card is the link. See scripts/listing.js for the details.
 */

import decorateListing from '../../scripts/listing.js';

export default async function decorate(block) {
  await decorateListing(block, { label: 'View offer', eyebrow: false });
}
