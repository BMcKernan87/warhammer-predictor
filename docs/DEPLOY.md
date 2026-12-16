# Deploying the Coach page

The Coach page is published as a Claude artifact for Bryan's own use. It is not hosted publicly anywhere else. Always deploy from `main` after the PR is merged.

1. **Stage.** From a clean checkout of the merged commit:
   `python tools/stage_web.py --rules <compiled-rules-dir> --out <new-dir>`.
   The compiled rules come from the saved bundle, for example `coach-local/rules_2026-12-11.zip`. They never go in git.
2. **Plan.** Save the live page's `release.json` (from the artifact), then run:
   `python tools/deploy_plan.py --staged <new-dir> --live <live-release.json> --previous-version <live version id>`.
   - The tool refuses a dirty or unknown source.
   - It carries the live page's private `meta_*` entries into the staged manifest and recomputes the digest.
   - It writes `<new-dir>.DEPLOY.json`, which lists the changed and removed files, what to publish, and the rollback commit and version.
3. **Smoke check.** Run `node tools/smoke.js <new-dir>` with Playwright available. It serves the release and opens it at 400px and 1280px. It visits each activity link, Games and tabletop mode, and fails on any page error or horizontal overflow. Blocked font or CDN requests are ignored.
   Then run `node tools/a11y.js <new-dir>`. In light and dark mode at 400px and 1280px it visits the activity views, starts a practice decision, opens the preparation flow and tabletop mode, and fails on controls without a name or label, targets under 24x24px (a checkbox or radio counts its label), text under WCAG AA contrast, controls reached by Tab with no visible focus, images without alt or duplicate ids.
4. **Publish.** Publish the files in `publish` (changed files plus `release.json`) with the artifact tools, and remove the files in `removed`. Because the artifact is public, pass `shared_live: public` and the artifact title.
5. **Record.** Note the new version id and the source commit. The live page should equal `main`.

**Rollback.** `DEPLOY.json` names the previous commit and version. Check out that commit, stage it the same way, and publish the files listed under `rollback.files`. The artifact database (games, lists, records) is not touched by file publishes.
