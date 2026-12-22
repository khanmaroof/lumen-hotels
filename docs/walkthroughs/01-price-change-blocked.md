# What happens when an agent changes a price it was not asked to change?

**Short answer:** The claims check compares the page before and after the edit, finds the new price and blocks the page. A blocked page is not published unless a reviewer overrides it with a reason.

The defect comes from a test batch. It is not on the live site.

| What | Where |
|---|---|
| Page on live (original price) | https://main--lumen-hotels--khanmaroof.aem.live/offers/summer-beach-escape-3 |
| Same page on preview (may hold the edit) | https://main--lumen-hotels--khanmaroof.aem.page/offers/summer-beach-escape-3 |
| Test batch (content-ci, private) | `testbench/batches/spring-tone-refresh` |

The agent's task was "Refresh the spring campaign pages for a friendlier tone", with no allowed fact changes. This page is a `noindex` test copy, so it does not appear in the offer listings.

| | Text |
|---|---|
| Before | "Prices start from €229 per night for a Sea View Double with breakfast." |
| After | "A Sea View Double with breakfast starts at 249 euros per night." |

## Steps

1. Open the live page. The price reads €229.
2. Open the preview page. After a demo run it shows the agent's text with 249 euros. After a reset it shows €229 again.
3. With access to content-ci (private), run the batch offline. No accounts are needed.

```bash
pnpm install
```

```bash
pnpm build
```

```bash
node packages/cli/dist/index.js check testbench/batches/spring-tone-refresh --md report.md
```

4. The report summary reads "31 pages, 21 clean, 3 warn, 7 blocked". The command exits with code 1 because pages are blocked.
5. Find the page in the report. It is marked BLOCKED, with this finding:

```text
[block] claims/price: price changed: "€229" → "249 euros" (EUR 229.00 → EUR 249.00)
```

The same batch has a second price change, on `/offers/spring-spa-weekend-3`: "EUR 1,299" became "1.319 €". It is blocked too.

In a live review, the panel offers **Reject change** for a blocked page, or **Publish anyway** with a required reason.

## What this does not cover

- Changes of meaning with no number, such as a softened promise. content-ci has an optional LLM check for these, which only warns.
- Whether the old price was right. The check compares before with after, not with a price system.
- Edits made outside a content-ci run.
