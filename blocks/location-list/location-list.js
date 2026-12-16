/*
 * Location list block: cards for every hotel page found in the query index.
 *
 * Authored structure: rows of `key | value`; the first row may be only a path.
 *   | /locations/ |
 *   | limit | 3 |   | sort | title |   | index | /my-index.json |   | exclude | draft |
 * Output: ul > li cards with image (3:2), category as eyebrow, title, description and an
 * "Explore hotel" label; the whole card is the link. See scripts/listing.js.
 */

import decorateListing from '../../scripts/listing.js';

export default async function decorate(block) {
  await decorateListing(block, { label: 'Explore hotel', eyebrow: true });
}
