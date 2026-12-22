# How do the English, German and French pages work?

**Short answer:** English is at the site root, German under `/de/` and French under `/fr/`, with the same paths below. Each language is separate authored content, and a later English edit does not update the translations.

| Language | Example page |
|---|---|
| English | https://main--lumen-hotels--khanmaroof.aem.live/offers/spring-city-break |
| German | https://main--lumen-hotels--khanmaroof.aem.live/de/offers/spring-city-break |
| French | https://main--lumen-hotels--khanmaroof.aem.live/fr/offers/spring-city-break |
| Code | `scripts/i18n.js` |

## Steps

1. Open the English page, then switch language with the switcher in the header. You land on the same offer in that language.
2. Compare the facts. Prices and dates keep their values in local formats.

| English | German | French |
|---|---|---|
| "€189 per night" | "189 € pro Nacht" | "189 € la nuit" |
| "1 March – 30 April 2027" | "1. März bis 30. April 2027" | "du 1er mars au 30 avril 2027" |

3. Open `/de/offers/`. The listing shows German pages only.
4. View the page source in the browser inspector. `<html lang>` follows the path, and `hreflang` links are added by script for the languages the page exists in.

## How it works

- The language comes from the path. Each language has its own `nav` and `footer`.
- Short interface strings, such as button labels for the gallery, are in `scripts/i18n.js`. Authors cannot edit them in da.live. A missing key falls back to English.
- Page text is authored content in da.live.
- The switcher uses `/query-index.json`. If a page is not listed there in the other language, it links to that language's home page.

## What this does not cover

- **Translations do not follow later English edits.** If an English price or date changes, the German and French pages keep the old one.
- **Nothing checks this yet.** content-ci compares a page before and after within one language. It does not check that a translation has the same facts as the English page.
- The `-2` and `-3` `noindex` test copies are English only.
