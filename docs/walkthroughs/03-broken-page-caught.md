# What if a content edit breaks the page without changing any facts?

**Short answer:** With rendered checks on, content-ci loads the preview and live versions in a browser and reports what the edit made worse. A block that no longer loads or renders empty blocks the page.

These defects come from a test batch. They are not on the live site, and the batch is meant for preview only.

| What | Where |
|---|---|
| Block name typo | https://main--lumen-hotels--khanmaroof.aem.live/stories/slow-travel-spring |
| Emptied cards | https://main--lumen-hotels--khanmaroof.aem.live/offers/spring-spa-weekend |
| Test batch (content-ci, private) | `testbench/health-demo` |

The batch holds six pages. Each gets a tone edit, and five also get one defect. Two examples:

| Page | Edit | Expected findings |
|---|---|---|
| `/stories/slow-travel-spring` | Block `columns` renamed to `column`, which the site does not have | `block-not-loaded` (block), `request-failed` (warn) |
| `/offers/spring-spa-weekend` | The three card rows stay, their content is removed | `block-empty` (block), `image-missing` (warn) |

The others are a missing card photo, a removed hero picture and a hashtag too wide for a phone screen. The sixth page is a wording-only control with no health finding expected. These are the results the batch's test file expects. The rules are tested offline on a small sample site; findings from this batch on the real site are not recorded yet.

## Steps

1. Open the two live pages and note the columns on the story and the three cards on the offer.

The rest needs content-ci (private), Google Chrome and your own credentials. The agent identity must be allowed to preview.

2. Record versions, then write and preview the edits.

```bash
node packages/cli/dist/index.js run start testbench/health-demo --run-id my-health
```

```bash
node packages/cli/dist/index.js agent apply testbench/health-demo --run-id my-health
```

3. Run the checks in the browser.

```bash
node packages/cli/dist/index.js run check testbench/health-demo --run-id my-health --rendered --render-scope all --screenshots all --upload
```

4. Look for the findings above. Do not publish this run.
5. Put the preview back.

```bash
node packages/cli/dist/index.js rollback --run my-health --paths "/**"
```

## What this does not cover

- Plain `check` on local files. The health check needs rendered pages.
- Page speed. There is no performance check.
- Problems that are already on the live page. These are reported as information only.
