/*
 * Location list block: cards for every hotel page found in the query index.
 *
 * Authored structure: rows of `key | value`; the first row may be only a path.
 *   | /locations/ |
 *   | limit | 3 |   | sort | title |   | index | /my-index.json |   | exclude | draft |
 * Output: ul > li cards with image (3:2), category as eyebrow, title, description and an
 * "Explore hotel" label (localized); the whole card is the link. See scripts/listing.js.
 */

import decorateListing from '../../scripts/listing.js';
import { t } from '../../scripts/i18n.js';

export default async function decorate(block) {
  await decorateListing(block, { label: t('listing.hotel'), eyebrow: true });
}
