# Lumen Hotels

Demo site of a fictional three-hotel group (Marlow Bay, Kestrel Lake, Alderfjell), built on [AEM Edge Delivery Services](https://www.aem.live/) with da.live authoring. It is the target site of the [content-ci](https://github.com/khanmaroof/content-ci) spike, so it is styled like a production site while all names, offers and text are fictional.

## Environments
- Preview: https://main--lumen-hotels--khanmaroof.aem.page/
- Live: https://main--lumen-hotels--khanmaroof.aem.live/

## Documentation

Before using the aem-boilerplate, we recommend you to go through the documentation on https://www.aem.live/docs/ and more specifically:
1. [Developer Tutorial](https://www.aem.live/developer/tutorial)
2. [The Anatomy of a Project](https://www.aem.live/developer/anatomy-of-a-project)
3. [Web Performance](https://www.aem.live/developer/keeping-it-100)
4. [Markup, Sections, Blocks, and Auto Blocking](https://www.aem.live/developer/markup-sections-blocks)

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
| `columns` | `center` |
| `teaser` | Call-to-action banner; `light` variant, optional background picture |
| `terms` | Legal small print as a distinct notice (a `ul`, text unchanged) |
| `faq` | Native `details` elements |
| `gallery` | Image grid with a native `dialog` lightbox |
| `location-facts` | Facts as a `dl` |
| `offer-list`, `location-list` | Cards built from `/query-index.json` (shared code in `scripts/listing.js`, `styles/listing.css`); pages with `robots: noindex` are skipped |
| `fragment`, `widget` | Boilerplate fragment loader; `widget` belongs to the content-ci review panel |

## Content notes

- Listing blocks need the index config in the site's configuration service (`content/query.yaml`, with `title`, `description`, `image`, `robots` and `lastModified`). The copy used for this site is in the content-ci repository, `testbench/live/site-config/query.yaml`.
- Images authored in da.live are stored as `https://content.da.live/<org>/<site>/<folder>/media_*.jpg`; preview turns them into media-bus URLs. A bare relative `./media_*.jpg` is not ingested.
- Pages and images for the demo are written by content-ci (`content-ci seed`, `content-ci media upload`), not by hand. `tools/content-ci/` is the review panel and is maintained in content-ci.

## Installation

```sh
npm i
```

## Linting

```sh
npm run lint
```

## Local development

1. Create a new repository based on the `aem-boilerplate` template
1. Add the [AEM Code Sync GitHub App](https://github.com/apps/aem-code-sync) to the repository
1. Install the [AEM CLI](https://github.com/adobe/helix-cli): `npm install -g @adobe/aem-cli`
1. Start AEM Proxy: `aem up` (opens your browser at `http://localhost:3000`)
1. Open the `lumen-hotels` directory in your favorite IDE and start coding :)
