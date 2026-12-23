# whpredict: working rules for Claude

Warhammer 40K / Age of Sigmar matchup coach. Three parts: the static page in `web/` (coach persona "Pip"), the Python package in `src/whpredict/` (winner model, exact combat kernel, scoring ledger, rules builder), and `tools/` plus `reports/`. Read `docs/ROADMAP.md`, `docs/DATA.md` and `docs/ARCHITECTURE.md` before changing behaviour.

## Standing rules

- **Privacy.** Never put player names or player data on the page, and never attribute results to real people.
- **Naming.** The coach is called "Pip". Never call any feature "Know Thy Enemy". (The scouting-report code still uses internal `kte` identifiers in `web/kte.js`, `#kte-*` element ids and the `kte` db collection; never surface that expansion in user-visible text.)
- **Sources.** No scraping Best Coast Pairings. On Listhammer, use only the `/factions` pages. Ask Bryan before every download, of data or anything else.
- **Private data never goes in git:** `data/private/`, `data/raw/`, `data/labels/`, `data/holdout/`, `data/rules/wahapedia/`, and the compiled rules JSON (the `rules_build` output, and any `rules/` folder inside a staged release; `.gitignore` covers `/rules/` and `web/rules/`, so compile elsewhere or there). Only our own summaries may be committed, such as `web/rules_extra_40k.json`.
- **Credentials.** Never enter credentials, and never approve permission prompts on Bryan's behalf.
- **Honesty.** Every claim the page makes must be backed by its own tests or data. Unsupported mechanics are flagged, not approximated. Don't claim better accuracy until a preregistered holdout supports it (ROADMAP "Scientific guardrails"). The 25 Tabletop Titans / Art of War games (`reports/tt_validation_2026-11-30`) are development material, not a holdout.
- **Workflow.** Work on a branch, run all Python and JS tests, open a PR, and merge to main when green. Update `docs/DATA.md` or `docs/ROADMAP.md` whenever behaviour changes.

## Setup and tests

Confirmed 2026-12-07 with Python 3.13 and Node 22.

```bash
pip install -e ".[dev]"
python -m pytest                                    # 61 tests
npm install --prefix /tmp/wh-ui --no-save --package-lock=false jsdom@26.1.0   # once; same pin as CI
for f in tests/js/*.test.js; do NODE_PATH=/tmp/wh-ui/node_modules node "$f" || exit 1; done   # 214 scripts
```

- jsdom is pinned in `.github/workflows/ci.yml`, not in a `package.json`; the UI tests that need it (87 of them; `grep -lE "jsdom|fixtures/page" tests/js/*.test.js` lists them) fail without it. Keep the local pin in step with CI.
- No committed test needs the compiled rules bundle or `data/private/`; they use synthetic fixtures and `data/decision_points/`.
- CI (`.github/workflows/ci.yml`) also runs a synthetic-data smoke run, the decision-point replay and, in a real browser, `tools/journeys.js` (local run: put both jsdom and Playwright on `NODE_PATH`).

## Rules bundle and local preview

The page cannot boot without the compiled rules bundle (`rules/index.json` and one JSON per faction), which is not in git.

```bash
python -m whpredict.rules_build <wahapedia-export> <rules-dir>       # compile a permitted export
python tools/stage_web.py --rules <rules-dir> --out <new-dir>       # stage; add --extras <dir> for meta_*.json / meta_world_*.json / meta_winmix_<game>.json aggregates
python -m http.server --directory <new-dir>
```

Check pages at phone width (400px) and desktop width (`node tools/smoke.js <staged-dir>` does both; `node tools/a11y.js <staged-dir>` checks labels, contrast, focus and target size in light and dark mode). Deploy steps and rollback: `docs/DEPLOY.md`. Staging writes `release.json` with the source commit and file hashes. The data forecast's `meta_*` aggregates are built from private data and only appear when passed with `--extras`.

Tools that read `data/private/` or the rules bundle (run only with Bryan's inputs): `tools/build_web_data.py`, `aos_split.py`, `det_check.py`, `games_with_lists.py`, `herald_from_browser.py`, `save_event.py`, `skill_check.py`, `unit_impact.py`, `world_check.py`, `unitfreq.js`, `unitfreq_aos.py`, `featrun.js` (also Playwright), `winmix.js` (needs `meta_40k.json` or `meta_aos.json`), and the `whpredict factions` / `report` / `import-herald` commands.
