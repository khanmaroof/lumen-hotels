# Can an agent rewrite a page and still get it published?

**Short answer:** Yes. If every fact survives the rewording, the page is reported clean, a reviewer approves it, and content-ci publishes it.

| What | Where |
|---|---|
| Page on live | https://main--lumen-hotels--khanmaroof.aem.live/offers/spring-city-break |
| Same page on preview | https://main--lumen-hotels--khanmaroof.aem.page/offers/spring-city-break |
| Test batch (content-ci, private) | `testbench/live/spring-tone-30` |

The site is reset to the original text between demo runs, so what you see depends on the last run. After an agent run and before publishing, preview shows the rewrite and live shows the original.

| Before | After |
|---|---|
| "Spring City Break at Lumen Marlow Bay" | "Your Spring City Break at Lumen Marlow Bay" |
| "Rates start from €189 per night for a Harbour Double." | "Rooms start at 189 euros a night for a Harbour Double." |
| "Book two nights or more and save 20% on every night after the first." | "Stay two nights or more and you will save 20% on every night after the first." |
| "This offer is valid 1 March – 30 April 2027." | "Good news for early planners: this offer is valid March 1 to April 30, 2027." |

The price, the discount and the dates are written differently but mean the same.

## Steps

1. Compare the two pages above.
2. With content-ci (private), run `check` on `testbench/batches/spring-tone-refresh`, as in [the price walkthrough](01-price-change-blocked.md). `/offers/spring-city-break` is listed as CLEAN with 0 findings. The report also notes, for information, that the disclaimer "prices include vat." was already missing before the edit.

The live flow needs content-ci and your own credentials for the da.live site. It writes to the real site.

3. Record versions, let the scripted agent write and preview, then check. Use a new run id each time.

```bash
node packages/cli/dist/index.js run start testbench/live/spring-tone-30 --run-id my-run
```

```bash
node packages/cli/dist/index.js agent apply testbench/live/spring-tone-30 --run-id my-run
```

```bash
node packages/cli/dist/index.js run check testbench/live/spring-tone-30 --run-id my-run --upload
```

The batch also holds defect pages, so the check exits with code 1. That is expected.

4. Print the review panel link and open it. Choose **Approve page** (or approve all ready pages), then save the review.

```bash
node packages/cli/dist/index.js review-url cs-my-run
```

5. Publish what was approved.

```bash
node packages/cli/dist/index.js publish --change-set cs-my-run
```

6. Reload the live page. It now shows the new wording.

7. To put the site back to the original text, restore and publish the baseline.

```bash
node packages/cli/dist/index.js demo reset testbench/live/spring-tone-30/base --label baseline-v2
```

Three rehearsals of the whole demo script on the 31-page batch took 196 to 234 seconds each.

## What this does not cover

- Whether the new tone is any good. A clean result means no check found a problem.
- Small shifts in promises that carry no number. See the optional LLM check in content-ci.
