/*
 * Offer list block: cards for every offer page found in the query index.
 *
 * Authored structure: rows of `key | value`; the first row may be only a path.
 *   | /offers/ |
 *   | limit | 6 |   | sort | title |   | index | /my-index.json |   | exclude | draft, test |
 * Output: ul > li cards with image (3:2), title, description and a "View offer" label (localized);
 * the whole card is the link. See scripts/listing.js for the details.
 */

import decorateListing from '../../scripts/listing.js';
import { t } from '../../scripts/i18n.js';

export default async function decorate(block) {
  await decorateListing(block, { label: t('listing.offer'), eyebrow: false });
}
