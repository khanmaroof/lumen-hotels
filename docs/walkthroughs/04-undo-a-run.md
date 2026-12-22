# How do I undo what an agent did?

**Short answer:** content-ci saves a version of every page before the run, so you can restore the pages of one run, all of them or only those matching a path.

This needs content-ci (private) and your own credentials for the da.live site. From the live site alone you can only see the result.

| What | Where |
|---|---|
| Page used below | https://main--lumen-hotels--khanmaroof.aem.live/offers/summer-beach-escape-3 |
| Preview of the same page | https://main--lumen-hotels--khanmaroof.aem.page/offers/summer-beach-escape-3 |
| Content and version history | https://da.live/#/khanmaroof/lumen-hotels (needs sign-in) |

## Steps

The run must have been started with `run start` before the agent wrote anything, as in [the tone edit walkthrough](02-tone-edit-approved.md).

1. Find the run id. Each line shows the run, the agent, the start time, the page count, the last event and the task.

```bash
node packages/cli/dist/index.js runs
```

2. Restore one page of the run.

```bash
node packages/cli/dist/index.js rollback --run my-run --paths "/offers/summer-beach-escape-3"
```

3. The output lists the restored pages as previewed, and any page with no pre-run version as missing. Reload the preview page: the price is €229 again.

4. To restore every offer page of the run, use a pattern. Add `--publish` when the restored pages must also go live, for example after the run was published.

```bash
node packages/cli/dist/index.js rollback --run my-run --paths "/offers/**" --publish
```

5. Run `runs` again. The last event of the run is now `rolled-back`.

In one rehearsal on 12 pages, restoring the single price page took 9 seconds.

The review panel also has **Roll back this run…** for a review with published pages. It acts on the run, not on a path.

## What this does not cover

- Edits made without a recorded run. There is no pre-run version to return to.
- Keeping later edits. Restoring a page brings back the whole pre-run version, so anything written to it afterwards is replaced.
- Code changes in this repository. Use git for those.
- Running the command from another machine. The CLI reads its run records from local files.
