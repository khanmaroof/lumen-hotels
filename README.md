# Lumen Hotels

Demo site of a fictional three-hotel group (Marlow Bay, Kestrel Lake, Alderfjell), built on [AEM Edge Delivery Services](https://www.aem.live/) with da.live authoring, in English, German and French. It exists as a realistic target for content-ci, a tool that treats AI-agent content edits like pull requests: versions before the run, checks, reviewer decisions, gated publish and rollback. All names, offers and text are fictional. content-ci is kept in a private repository.

## Links

- Live: https://main--lumen-hotels--khanmaroof.aem.live/ ([Deutsch](https://main--lumen-hotels--khanmaroof.aem.live/de/), [Français](https://main--lumen-hotels--khanmaroof.aem.live/fr/))
- Preview: https://main--lumen-hotels--khanmaroof.aem.page/
- Content in da.live: https://da.live/#/khanmaroof/lumen-hotels (needs sign-in and access)

## See it in action

| Walkthrough | What it shows |
|---|---|
| [A price change is blocked](docs/walkthroughs/01-price-change-blocked.md) | An agent asked for a friendlier tone changes a price, and the page is blocked. |
| [A tone edit is approved](docs/walkthroughs/02-tone-edit-approved.md) | A rewording that keeps every fact passes and can be published. |
| [A broken page is caught](docs/walkthroughs/03-broken-page-caught.md) | A content edit that breaks the rendered page is found by the page health check. |
| [Undoing a run](docs/walkthroughs/04-undo-a-run.md) | An agent run is rolled back by run id and page path. |
| [Three languages](docs/walkthroughs/05-three-languages.md) | How the German and French pages work, and what they do not do. |

## Design system

- Tokens (colours, radii, type scale, focus ring) live in `styles/styles.css`. Fonts are system stacks: no web fonts, no external requests.
- Section styles (authored with a `section-metadata` block, `style` row): `light`, `dark`, `highlight`, `narrow`, `offer-details`, `faq`. Buttons come from the usual EDS `strong` / `em` links.
- `scripts/scripts.js` adds what the boilerplate lacks: `decorateSectionMetadata`, `decorateOfferDetails` (marks the price and validity paragraphs of an offer page by content) and a `faq` auto-block (a section with style `faq` becomes the block).

## Blocks

| Block | Variants / notes |
|---|---|
| `header`, `footer` | Authored in `/nav` and `/footer`; the header has a Book button, dropdowns and an accessible hamburger |
| `hero` | `compact`, `light`; gradient fallback when there is no image |
| `cards` | `offers`, `amenities` |
| `columns` | `center`, `stats` (2 to 4 cells: bold number, label) |
| `teaser` | Call-to-action banner; `light` variant, optional background picture |
| `terms` | Legal small print as a distinct notice (a `ul`, text unchanged) |
| `faq` | Native `details` elements |
| `gallery` | Image grid with a native `dialog` lightbox |
| `location-facts` | Facts as a `dl` |
| `quote` | One quotation with an optional attribution (`figure`); authors type the quotation marks |
| `offer-list`, `location-list`, `story-list` | Cards built from `/query-index.json` (shared code in `scripts/listing.js`, `styles/listing.css`); pages with `robots: noindex` are skipped |
| `library-metadata` | The author's note under an example in the block library (`/library/blocks/`), not for guest pages |
| `fragment`, `widget` | Boilerplate fragment loader; `widget` belongs to the content-ci review panel |

## Languages

- English is the default at the site root (paths unchanged); German lives under `/de/`, French under `/fr/`. Every translated page mirrors the English path (`/offers/spring-spa-weekend` => `/de/offers/spring-spa-weekend`, `/` => `/de/`), and each language has its own `/de/nav`, `/de/footer`, `/fr/nav`, `/fr/footer`.
- `scripts/i18n.js` holds the locale helpers (`getLocale`, `localePrefix`, `localizePath`, `stripLocale`, `t`) and the UI strings (aria-labels, card labels, gallery and map texts) for en / de / fr; unknown keys fall back to English. Page copy is authored content, not in code.
- `<html lang>` follows the path. `hreflang` links (with `x-default` = English) are added after LCP from `/query-index.json`, only for languages the page exists in and never on `noindex` pages. The header language switcher links to the same page in the other languages when it is in the index, otherwise to that language's home page.
- Listing blocks list only pages of the current language: an authored `/offers/` lists `/de/offers/` on German pages.
- To add a language: add it to `LOCALES` and to each language block of `STRINGS` in `scripts/i18n.js` (and to `LOCALE_RE`), then publish its pages and nav / footer fragments under `/<code>/`. See [Three languages](docs/walkthroughs/05-three-languages.md) for the limits.
- The `-2` / `-3` `noindex` page variants (content-ci test fixtures) are English only and not translated.
- The header uses the hamburger menu below 1200 px: the desktop row with the switcher needs about 1140 px in German and French. Page layouts keep the 900 px breakpoint.
- Page copy is translated in content-ci (`testbench/live/i18n/`) and seeded to da.live; prices and dates keep their values in local formats.

## Content notes

- Listing blocks need the index config in the site's configuration service (`content/query.yaml`, with `title`, `description`, `image`, `robots` and `lastModified`). The copy used for this site is in the content-ci repository, `testbench/live/site-config/query.yaml`.
- Images authored in da.live are stored as `https://content.da.live/<org>/<site>/<folder>/media_*.jpg`; preview turns them into media-bus URLs. A bare relative `./media_*.jpg` is not ingested.
- Pages and images for the demo are written by content-ci (`content-ci seed`, `content-ci media upload`), not by hand. `tools/content-ci/` is the review panel and is maintained in content-ci.

## Local development

Clone this repository and install the dev dependencies:

```sh
git clone https://github.com/khanmaroof/lumen-hotels.git
cd lumen-hotels
npm i
```

Start the [AEM CLI](https://github.com/adobe/helix-cli). It serves your local code with the previewed content at `http://localhost:3000`:

```sh
npx -y @adobe/aem-cli up
```

There is no build step. Merging `main` ships code; content is published separately. A pull request needs a `https://{branch}--lumen-hotels--khanmaroof.aem.page/{path}` link to the changed page.

## Linting

```sh
npm run lint
```

## Edge Delivery Services documentation

- [Developer tutorial](https://www.aem.live/developer/tutorial)
- [The anatomy of a project](https://www.aem.live/developer/anatomy-of-a-project)
- [Web performance](https://www.aem.live/developer/keeping-it-100)
- [Markup, sections, blocks and auto blocking](https://www.aem.live/developer/markup-sections-blocks)
