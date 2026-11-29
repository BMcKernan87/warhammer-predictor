# Data guide

The winner model is only as good as the games you feed it. This file says what
to collect and how.

## Games CSV

Start from `data/templates/games_template.csv`. One row per game.

| Column | Required | Notes |
|---|---|---|
| game_id | yes | Unique |
| date | yes | `YYYY-MM-DD` of the game (not when you recorded it) |
| rules_snapshot | yes | e.g. `11e-2026-10-balance`. Never mix snapshots without labelling them |
| player_a, player_b | yes | Consistent spelling: player skill is the strongest single predictor |
| faction_a, faction_b | yes | |
| detachment_a, detachment_b | no | Use ` + ` to join multiple detachments, consistently |
| mission_a, mission_b | no | Each player's own primary mission card |
| terrain_format, layout | no | e.g. `Crucible of Battle`, `A` |
| first_turn | no | `A` / `B`. Only if known before the forecast cutoff |
| event, list_a, list_b | no | Free text / URL |
| winner | yes | `A`, `B` or `draw` |
| vp_a, vp_b | no | Final VP. If a concession makes them disagree with `winner`, put "concession" in `source` |
| r1_vp_a … r5_vp_b | no | VP scored in each battle round. Powers the per-round outlook |
| source | no | Provenance: event export, video URL, etc. |

Missing values stay blank. Never fill a blank with zero or a guess.

## Where to get games

1. **Tournament results exports** (best volume): player, faction, detachment,
   opponent, result, often VP. Hundreds of games per month.
2. **Your own and your club's games**: you control quality and can record
   per-round VP and first turn.
3. **Battle reports**: richest detail, lowest volume, and edited for
   entertainment. Use them for tactical study, not as the bulk of training data.

Respect each source's terms of use; store raw sources privately and only
publish derived data you're allowed to share.

## Splits and leakage

- Split by **date** (`backtest --cutoff`), never by shuffling rows.
- A game's features only use results from **earlier dates**; this is tested.
- Once you've looked at a test period's results, it becomes development data.
  Keep a fresh, untouched period for the final check.
- The three Art of War games are development fixtures only.

## Unit profiles and mission notes

`data/templates/units_template.json` and `mission_notes_template.json` show the
formats. Fill them from your verified 11th-edition rules; the templates contain
placeholders, not real datasheets.

## Source notes (checked 2026-11-28)

- **Best Coast Pairings** shows 11th-edition events with each player's faction,
  primary mission card and per-round scores, but its Terms of Service forbid
  robots, spiders or other automatic means of access. Don't scrape it. Use data
  you're entitled to (events you ran or played, organizer exports, or a data
  partnership with BCP).
- **Wahapedia** publishes an 11th-edition CSV data export (datasheets,
  abilities, stratagems) with a spec file. It has no game results, but is a
  candidate source for unit profiles once checked against the official rules.
  Credit "powered by Wahapedia" if you use it.
- **Tabletop Herald** (German events): public pairings and rankings pages, robots.txt
  allows all crawlers, no terms of use found restricting access (checked
  2026-11-28). Pairings give both players, factions and detachments; rankings
  give each player's W/L/D per round. Collect by reading the rendered public pages
  at a polite pace (not their private API). Raw collected events live in
  `data/private/` (git-ignored: player handles are personal data). Convert with
  `whpredict import-herald --root data/private/tabletop_herald --out games.csv`.

## First real backtest (2026-11-28)

Train: Raccoon Rumble 2026 (590 games). Test: Canes Belli War (336 games).
Result: no model beat the baselines on Brier score (all 95% CIs cross zero).
Elo-only picked 57% of winners vs 51% for the base rate. The full model was
overconfident. Only 13 players appeared in both events, so player ratings
barely carried over. Canes Belli is now development data, not a holdout.

## Second backtest (2026-11-28, 7 events, 1,265 games)

Events: Capital Clash IX, Down the Rabbit Hole, Games Island 55, Märkische
Fuchsjagd 7, Raccoon Rumble 2026, Grotkicken 40, Canes Belli War. Skipped:
Playnetix Overkill (no results on the site) and Virtuelles Scheunenkloppen
(online event spread over two months, breaks time ordering).
52 players appear in 2+ events (13 before).

Train: 854 games before 2026-11-14. Test: 411 (Grotkicken + Canes Belli).
Model code unchanged since the first backtest (no tuning on test results).

| model | Brier | accuracy |
|---|---|---|
| base rate | 0.521 | 51% |
| faction only | 0.515 | 54% |
| Elo only | 0.509 | 59% |
| full | 0.502 | 57% |

Full model beats base rate and faction-only (95% CIs exclude zero) but not
Elo-only (CI [-0.018, +0.003]), so the release gate is not passed. On
Grotkicken alone (never examined before): full 63% accuracy. Calibration is
reasonable. Player skill is the dominant signal. Full report:
`reports/backtest_2026-11-28_herald.json`.

## Parser fix and new history (2026-11-28, evening)

- **Bug:** the first collection snippets identified players by the rank number
  shown before their name, so players without a Tabletop Herald rank were
  invisible and their neighbours' pairings got chained ("16-3 3-5 5-7").
  Every chained game puts a player in two games in one round, which the
  importer's duplicate check drops, so earlier data is clean but incomplete.
  Fixed snippets (card-based) are in `tools/herald_collect.js`.
- Added Heiner Cup #11 (33 games), Games Island 56 (24), No Mercy Cup 17 (30)
  with the fixed parser: zero result conflicts.
- History now: 1,515 games, 576 players, 70 in two or more events. 67 of the
  196 December test registrants appear in the history.
