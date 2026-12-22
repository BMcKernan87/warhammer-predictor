# Weekly data refresh

The Coach page's data comes from four public sources. This runbook brings them up to date once a week. Every
collection step runs in the **built-in browser on the owner's computer** (the Claude desktop app), on rendered public
pages only, so a refresh needs that computer online with the app open.

House rules that apply to every step:

- No player data on the page or in git. Handles are hashed or dropped in the browser before anything leaves it.
- Raw collections go to `data/private/` (git-ignored). Only aggregates are committed.
- No BCP scraping. Listhammer: only the `/factions` pages (its robots.txt blocks `/events`, `/players`, `/list`, `/api`).
- Moving data out of the browser means one browser download into the owner's Downloads folder. **Ask the owner
  before every download.** The built-in browser saves it under a random `<guid>.tmp` name of the right size; stage that
  file (device tools), copy it into `data/private/` under a dated name, and tell the owner which `.tmp` files they can delete.
- If nobody answers, leave the collected data in the browser's localStorage, finish what you can and report what's waiting.

## 0. Working copy of the page

The rules data (Wahapedia export) is not in git. Read the published Coach artifact's files into a scratch folder `app/`
(Artifact read with `paths`, including `rules/index.json`, `rules/40k/*.json`, `rules/aos/*.json`), and copy `web/*` over
them so `app/` matches `main`. The list tools read `app/rules` and `app/listparse.js`.

## 1. New Tabletop Herald events (results)

1. Open `https://www.tabletop-herald.com/warhammer-40000/de/tournaments?view=past&page=1` and the `age-of-sigmar`
   equivalent; list singles events ("Klassisch", not Team or 2 vs 2) with 8+ ranked players finished since the newest
   event already under `data/private/tabletop_herald/` (40K) or `data/private/aos_tabletop_herald/` (AoS), going by each
   folder's `meta.json` date, or since the newest collection still waiting in the browser's localStorage
   (`__refresh_<date>_40k` / `_aos`). The past view also lists some future events at the top; skip those, and skip
   events whose last round has no results yet.
2. For each event run `heraldEvent(game, {id, date, name})` from `tools/herald_collect.js` (current site; it hashes
   players in the page and skips painting badges). Check that every pairing's W/L/D agrees between the two players.
   Use one browser tab: opening another page in the collecting tab stops the run.
3. Download the collected JSON (ask first), then:
   - 40K: `python tools/herald_from_browser.py <file> data/private/tabletop_herald`
   - AoS: `python tools/aos_split.py <file> app/rules/aos data/private/aos_tabletop_herald`

## 2. Army lists

Collect each new event's public lists with `heraldLists(game, id)` (`tools/herald_collect.js`): it drops the dialog
header, any free text and the list title, keeps the unit lines, and retries dialogs that open late. Then:

- **AoS:** run `aosLists(id)` for every new event (from any tabletop-herald.com page), then `aosEncode` and download
  (ask first). Merge the new events into the newest `data/private/aos_lists_*.json`, then
  `python tools/unitfreq_aos.py data/private/aos_lists_<date>.json app/rules/aos web/unitfreq_aos.json`.
- **40K:** collect the new events' public lists into `data/private/herald_lists_<date>.json` (event -> list texts), then
  `node tools/unitfreq.js data/private/herald_lists_<date>.json` (run from the folder holding `app/`, see the script) and
  copy the result to `web/unitfreq_40k.json`.

- **40K, outside Germany:** on grimslate.com, run `tools/grimslate_collect.js` (see its header) for any newly archived
  events outside Germany, then save `gsAggregate()` with `source` and `collected` as `web/unitfreq_world_40k.json`.
  Nothing personal leaves the browser, so no download is needed: copy the JSON out of the console.

## 3. Worldwide results (Listhammer)

**Check first:** since 2026-12-08 Listhammer's robots.txt disallows Claude's crawlers site-wide and reserves AI use. Don't
run this step until Listhammer has agreed to it.

Re-read the 28 40K and 26 AoS `/factions` pages for the current balance window and save them as
`data/private/listhammer/listhammer_world_<date>.json` (download, ask first). Rerun `python tools/world_check.py` and
note the result in `docs/DATA.md` only if it changes the verdict.

## 4. Rebuild the page data

```
python tools/build_web_data.py data/private/tabletop_herald web/data.json data/playbooks.json
python tools/build_web_data.py data/private/aos_tabletop_herald web/data_aos.json data/playbooks_aos.json
python tools/skill_check.py        # player-skill shift; update SKILL in web/ground.js only if the check still passes
```

When the earlier raw events are not to hand (they are not in the cloud workspace), don't rebuild: add the new games and lists to
the published counts, then score the forecasts as they were published on the new games.

```
python tools/forecast_check.py <new-events-root> web/data.json <extras-dir>/meta_world_40k.json   # before merging
python tools/merge_results.py <new-events-root> web/data.json
python tools/merge_unitfreq.py web/unitfreq_40k.json <new-unitfreq.json> <date>
```

Whenever `meta_40k.json` (and its winning lists) changes, rebuild the "Compare to winning lists" summary. It reads the
staged page with the rules bundle and `meta_40k.json`, takes about 5 minutes, and its output goes next to the other
`meta_*.json` extras, never into git:

```
NODE_PATH=/tmp/wh-ui/node_modules node tools/winmix.js <staged-dir> <extras-dir>/meta_winmix_40k.json
```

## 5. Battle-report transcripts

Check `https://www.youtube.com/@TabletopTitans/videos` for new 40K (11th edition) or AoS (current General's Handbook)
battle reports. On each watch page, open the description, press "Show transcript" and read the segments (the
`__grab` snippet in the 2026-11-29 session; captions via the timedtext API come back empty). Save them under
`data/private/transcripts_tabletop_titans/` (download, ask first) and add them to `catalogue.json`. They feed the blind
tests in `reports/`; transcripts are never committed or published.

## 6. Check, publish, commit

1. `pytest -q` and `for t in tests/js/*.test.js; do node "$t"; done` must pass.
2. Load the page in the local harness and check a 40K and an AoS example render with no errors.
3. Publish the changed files to the Coach artifact (same URL), then commit with a dated message and push to `main`.
4. Add a short dated section to `docs/DATA.md`: what was added (events, games, lists, transcripts) and any check results.
5. Tell the owner in a few lines what changed, what is waiting for approval, and which `.tmp` files in Downloads can go.
