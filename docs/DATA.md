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

## Walk-forward accuracy (2026-11-28, 1,683 games, 26 events)

Added (card parser, zero conflicts): Holz-Hammer, Sachsengeballer 43, Mini
Turnier 5, Crew42 September, 7. TBP Cup.

Every game predicted by models fitted only on games from earlier dates
(`whpredict.walkforward`); the first ~240 games are warm-up. 1,445 scored.

| model | Brier | winner accuracy |
|---|---|---|
| base rate | 0.525 | 51% |
| faction only | 0.521 | 53% |
| Elo only | 0.514 | 58% |
| full (v1) | 0.512 | 57% |

- Full beats base rate (−0.012 [−0.021, −0.003]) and faction-only
  (−0.009 [−0.016, −0.001]); not distinguishable from Elo only
  (−0.002 [−0.010, +0.007]).
- Calibrated: predicted 0.67 → observed 0.68; 0.35 → 0.40.
- Confidence matters: 50–55% calls are right 53% of the time (n=673);
  55–60% → 56% (382); 60–70% → 64% (268); 70%+ → 66% (85).
- Accuracy by player history (3+ prior games): neither 53% (627),
  one 61% (275), both 58% (506).

**Verdict:** the predictions are honest and calibrated but only modestly
better than a coin flip overall. They are useful when the model is confident
(60%+, about a quarter of games). They are not "highly accurate", and the
limit is information about the players rather than the model.
Full output: `reports/walkforward_2026-11-28.json`.

## Army-only model (2026-11-28)

`models.army_model()`: faction and detachment only, no player information.
Walk-forward over the same 1,445 games: 53.9% winner accuracy, Brier 0.519
(base rate 51.3%, 0.525; difference −0.005 [−0.011, +0.001], so only
borderline significant). Calls of 55–60% were right 57% of the time (n=429),
60–70% right 59% (n=128). Army choice explains a small part of results;
player skill explains more. This is the model behind the army-vs-army web page.

## Official rules: Wahapedia data export (2026-11-28)

Downloaded the full data exports for 40K 11th edition (22 CSVs, updated
2026-11-23) and Age of Sigmar 4th edition (13 CSVs, updated 2026-11-22) from
wahapedia.ru/<game>/the-rules/data-export. Raw CSVs live in
`data/rules/wahapedia/` (git-ignored; re-download from Wahapedia).

`python -m whpredict.rules_build data/rules/wahapedia <out>` compiles them
into one JSON per faction (24 for 40K, 28 for AoS): unit stat lines, weapons,
abilities, keywords, points, leader attachments, detachments with their rules,
stratagems and enhancements (40K); warscrolls, weapons, abilities and faction
rules including battle formations (AoS). Space Marine chapters are filtered
from the Space Marines file by chapter keyword. Powered by Wahapedia.

## Coach web page: step-through plan, dice maths, ledger (2026-11-28)

`web/` holds the published page (rules JSON excluded: rebuild with `rules_build`).
- `calc.js`: exact dice kernel ported from `combat.py`, matching it to 1e-9 on the
  test cases; adds Devastating Wounds, Anti-X (incl. "Anti-Monster/Vehicle"), Blast,
  Torrent, Melta/Rapid Fire at half range, FNP and -1 damage parsed from abilities,
  and AoS Crit (2 Hits / Auto-wound / Mortal) and Ward.
- After the written analysis, a second Claude call returns a structured plan (moves and
  graded predictions with attack specs). The page computes attack-decided
  probabilities from the official profiles and uses them instead of Claude's estimate.
- Games tab extracts a game record from a battle-report transcript; Ledger grades
  locked (SHA-256) forecasts against records and reports Brier and calibration,
  split by calculated vs judgement probabilities.
- Archive P07 recomputed with the full profile (FNP 5+, Necrodermis): a full Deathwing
  Knights squad kills a full-health C'tan in one fight about 1 time in 860 million.
  The stated 80% should have been >99.9%. `web/archive_seed.json` is the seeded ledger.

## Age of Sigmar results (2026-11-28)

Collected 26 AoS 4th-edition events from Tabletop Herald (Jul–Nov 2026, current
General's Handbook season): 1,406 games. Same rendered-page method as 40K, run in a
same-origin iframe; handles are stored only as salted SHA-256 prefixes. Some rounds
had no published pairings (Sauerland Vol. 3 rounds 2–3, Dresden round 4, three
round-1 pages) and are missing. Herald's "Orruk Warclans" is split into Ironjawz /
Kruleboyz by battle formation; "Disciplines of Tzeentch" becomes Disciples of Tzeentch.
`tools/aos_split.py` converts the raw collection; `tools/build_web_data.py` builds the
page data and runs the walk-forward test.

Walk-forward over 1,135 scored games (`reports/walkforward_aos_2026-11-28.json`):

| model | winner accuracy | Brier |
|---|---|---|
| base rate | 51.5% | 0.525 |
| faction only | 47.6% | 0.525 |
| army (faction + formation) | 49.4% | 0.527 |
| player ratings only | 55.7% | 0.512 |
| full | 56.1% | 0.513 |

**Verdict:** in AoS, army choice alone does not predict winners in this data (no
better than chance); player skill does. Faction rates are tight: only Sons of
Behemat (37%, CI 27–49%), Blades of Khorne (41%) and Gloomspite Gitz (41%) sit clearly
below 50%, and Kharadron (70%, n=30), Idoneth (62%) and Kruleboyz (60%) above. The
page shows AoS matchups as even on army alone and says so.

AoS game plans (`data/playbooks_aos.json`) come from published faction guides and one
annotated tournament report; current-season annotated AoS battle reports in text are
scarce, so transcripts of video reports are the best source to add through the Games tab.

## Move-by-move game simulator (2026-11-28)

`web/sim.js`: Claude deploys both armies, then plays all ten player turns and writes a
post-game review (12 calls). Each activation carries the player's reasoning, a coach's
note and the alternatives considered. The page resolves every charge (2D6 vs the stated
distance) and every shooting and fight activation with the exact dice kernel against
each unit's current models and wounds, using either the most likely (median) outcome
or a random roll. The next turn's prompt carries the updated board and a log of what
happened, so the play reacts to results. Scoring is Claude's reading of the mission
from the board state and is not verified. Positions are zones, not geometry.

## Pip and generated game plans (2026-11-29)

Commentary on the page comes from Pip, an original coaching persona (a cheerful
six-sided die); nothing is attributed to real people, and player names were removed
from the reference-game labels. The "How each army should play this matchup" cards no
longer show what the reference games said: Pip generates each plan for the actual
lists from the official datasheets, applying `data/evaluation_framework.json`, an
evaluation method distilled from the reference games (unit jobs, stat checks, score
budgets, commitment windows, trading, deployment, screening, expansions). The old
per-faction notes are passed to Claude only as calibration examples, labelled not to copy.

## Scouting reports (2026-11-29)

A per-army breakdown tab: army rule and the breakpoints it changes, builds seen, key
units and synergies, detachment tools, early game, weaknesses, how to beat it, tricks
to respect. Death Guard (`data/scouting_death_guard_reference.json`) is hand-summarised from
a faction-breakdown video (SR-001) and checked against the datasheets; it is the
reference for depth and method. Every other army is generated by Pip from the official
Wahapedia rules (all detachments, full stratagem text for the most played ones, all
datasheets), our tournament stats (win rate, most played detachment combinations with
Herald's abbreviated names expanded, best and worst matchups) and the evaluation
framework, then cached in the page's shared db (`kte/<game>-<army>`). The breakdowns
also feed the analysis, game plans and simulator.

## Grounding pass (2026-11-29)

- **List reading** (`web/listparse.js`): reads app exports and plain lists — model counts, wargear lines, enhancements, Warlord, detachments and force disposition from the header, "Attached unit" groups and "X leading Y". Tested on 159 real tournament lists: 2,029 units read; points totals matched on 135 of 146 lists that state them; all detachments found on 129 of 159. Leaders can also be attached by hand on the Matchup tab.
- **Rules applied automatically** (`web/calc.js`): Stealth, "-1 to be hit / wounded" abilities (including those of attached leaders and their enhancements), cover (40K: BS worsened by 1; AoS: −1 to hit unless the target charged or has FLY), Heavy when stationary, Lance after a charge, Indirect Fire. Attached leaders cannot be shot while their bodyguard lives except with Precision. The simulator moves leaders with their bodyguard.
- **Real tournament lists**: Listhammer (listhammer.info) faction pages, GT-level events, last 4 weeks (5 Nov–1 Dec 2026): win rates, matchups, detachment combinations and 3 winning lists per faction for 54 factions. Player names removed. Raw file kept in `data/private/listhammer/` (not committed: the site permits reference use, not redistribution or training).
- **Mission rules**: users paste or upload their mission and scoring text on the Matchup tab; it is stored in the page's shared database and fed to every analysis and the simulator. Without it, scoring claims are tagged Unverified.
- **Source tags**: every generated claim ends with [Rule], [Maths], [Data], [List], [Mission], [Judgement] or [Unverified], rendered as coloured labels.
- **Simulation checks**: a game record can be replayed in the simulator with the same lists; the Ledger compares winner, victory points and destroyed units with the real game.

## Unit review (2026-11-29)

`web/unitreview.js`. Each unit in a list gets a score per battlefield role: hammer, ranged threat, anvil, screen, skirmisher/action unit, objective holder, support/force multiplier, transport (40K only) and harasser. Role definitions follow Goonhammer's "Assessing army lists, part 2: real battlefield roles" and Bell of Lost Souls' piece on trades, baits and bricks.

- **Role score** = the unit's percentile among every datasheet of its own faction (at default size and loadout) on that role's measure. Measures: exact expected damage against the opponent's actual units (or five real reference datasheets when no opponent is pasted) per 100 points and in total; standard volleys needed to destroy it (20 attacks S5 AP-1 D1, and 4 attacks S12 AP-3 D6+1; AoS equivalents); models per 100 points; Move plus Deep Strike/Scouts/Infiltrators/Fly/Lone Operative/Stealth; OC per 100 points; rules that buff friendly units or debuff enemies; transport capacity.
- **Synergy** (0–100, starts at 50): attached leaders, enhancements, keyword-specific buffs from other units in the list; minus for a leader left unattached or with nothing to lead.
- **Effectiveness** = 75% role score + 25% synergy, for the role the unit plays in this list. Pip (Claude) picks that role from the list and opponent, writes the verdict with source tags, and names a better option where there is one; the page lists faction units that score higher for the same job at up to 125% of the points.
- Limits: no detachment rules or stratagems, no terrain, loadouts from the list's wargear lines or the datasheet default. It is a score, not a win probability.

## List composition in the forecast (2026-11-29)

The Matchup tab now shows a list-composition comparison under the data forecast: points-weighted unit effectiveness against the faction's typical unit, weak picks, thin roles, and for each of the opponent's eight most expensive units the best single answer (share of it destroyed in one activation, no buffs or cover). This review goes into Pip's analysis, game plans, step-by-step plan and simulator.

Pip now gives two win forecasts: the unchanged data forecast (army and detachment only) and a list-adjusted forecast with each adjustment listed in percentage points and tagged with its source, normally within 15 points. Both are locked with the forecast, and the Ledger compares their winner picks and Brier scores once games are graded. The list-adjusted number is unvalidated until that comparison has enough games.

## Built-in mission rules (2026-11-29)

`web/missions_40k.json`: the 11th edition Mission Deck 2026-27, summarised in our own words from Wahapedia's mission-deck page. It holds the scoring of all 25 primary missions, the force-disposition matrix, the 18 secondaries, 6 twists, the deployment names and the VP caps. The matrix was cross-checked with game-datamissions.com and cadetcraft.com. Each army's Force Disposition sets its primary mission, and that mission's scoring goes into every analysis, game plan, unit review and simulation. Rules the user adds on the Matchup tab take priority. Not included: deployment map shapes, because the source shows them only as images. The source does not say when Meatgrinder's opponent's-home-objective line scores. There is no AoS deck yet. Since 2026-12-09 the six primaries that score an action (Triangulation, Gather Intel, Vital Link, Extract Relic, Vanguard Operation, Sabotage) also say what the action is: phase, which unit, where, and when it completes. A grader found Pip could not plan around Vanguard Operation without it.

## Fallback when Claude is unavailable (2026-11-29)

`web/llm.js`. Every AI step (analysis, plan, game plans, unit review, scouting reports, simulator turns, transcript extraction, grading) goes through `askFor()`. It uses Claude through the artifact's connection. If Claude is unavailable or rate-limited, it shows the exact prompt with a copy button and a box to paste an answer from another assistant such as ChatGPT. It does the same when the viewer picks "ChatGPT (or another assistant)" at the top of the page. The box (2026-12-08) is titled "Ask ChatGPT for this step", has a "Copy for ChatGPT" button and an "Open ChatGPT" link (chatgpt.com, opened outside the viewer). The copied text is the exact prompt Claude would get: Pip's instructions plus the facts and rules blocks for that step. Copying uses the clipboard API from the click, then falls back to selecting the text and `execCommand("copy")`, then to asking for Ctrl+C; the clipboard path was checked to work inside the Claude viewer frame. After a rate limit it stays in paste mode for 10 minutes. Pasted answers are labelled as not written by Claude. The page can't call other AI services directly: the artifact sandbox blocks outside requests, and an API key in a shared page would be exposed.

**Local copy with your own API keys (2026-12-07).** When the page runs from the local preview (`tools/stage_web.py` then `python -m http.server`), it has no artifact connection, so a "Local copy: your API keys" panel appears under "AI answers from". The viewer pastes an Anthropic key, an OpenAI key or both. Keys are kept only in that browser's localStorage (`llm-key-anthropic`, `llm-key-openai`), never in code, the URL or git, and "Forget keys" removes them. Order: Claude through the key (`claude-opus-5-5` by default; effort high for complex steps, medium otherwise) answers first. On a limit, spend cap, billing or overload error it falls back to ChatGPT through the key (OpenAI Responses API, `gpt-6.2-astra` by default; both models can be changed in the panel). If ChatGPT is also limited, or has no key, the paste box appears as before. A rejected key is reported, not switched. "ChatGPT only" is an extra choice in local mode. ChatGPT answers are labelled as not written by Claude. Calls are billed to the viewer's API accounts, separate from Claude or ChatGPT subscriptions. Inside the Claude viewer the panel stays hidden and nothing changes, because the sandbox blocks both services. Tested with a synthetic fetch in `tests/js/llm_keys.test.js`; Anthropic's API answers the browser CORS preflight for this header set (checked 2026-12-07); OpenAI's browser access was not checked from here. How to run the local copy on Windows: docs/LOCAL.md.

## 11th edition rules in the dice maths and prompts (2026-11-29)

These were checked against Wahapedia's 11th edition core rules page, the BoLS core-rules article and the 11th edition field manual, and found to differ from what the page assumed:
- **Cover** worsens the attacker's BS by 1. It does not improve the save. Stealth gives the same benefit of cover and does not stack with it. Ignores Cover cancels terrain and Indirect Fire cover, but since the December 2026 balance update not the benefit of cover from Stealth. Plunging Fire improves BS by 1.
- **Indirect Fire** hits only on unmodified 6s (4+ if the unit stayed still and a friendly unit can see the target), with no hit re-rolls, and the target always has cover.
- **Conditional weapon keywords** ("LETHAL HITS: MONSTER/VEHICLE", "SUSTAINED HITS 1: non-MONSTER/VEHICLE", "ANTI-non-MONSTER/VEHICLE") apply only against matching targets. Also handled: Cleave X (+X attacks per 5 target models), Blast X, and Psychic attacks, which ignore negative hit and BS modifiers.
- The wound table is unchanged. The ±1 cap on hit and wound modifiers is assumed, because the sources we read don't state it.
`calc.js` follows these rules (tests: `scratchpad calctest.js`, plus hand checks). Prompts now carry `CORE_RULES_40K` (in `ground.js`), full datasheet ability text, default wargear, wargear options, transport capacity, points, Leader and Support status, and the page's exact engagement maths (`urKeyMaths`).

## Worldwide results (Listhammer, 2026-11-29)

40K: 28 faction pages, "Since Dataslate (Sep 30)", GTs + RTTs (3+ rounds, 8+ players): 1,587 events, about 46,000 games, with win rates against every other faction. AoS: 26 pages since the Sep 23 battlescroll, 350 events. Collected from the allowed /factions pages only (Listhammer's robots.txt blocks /events, /players, /list and /api). Raw file in `data/private/listhammer/`.

**Check** (`tools/world_check.py`): predictions for German Herald games from 2026-10-01 (1,282 games; the worldwide data contains no Herald events):

| model | Brier | accuracy |
|---|---|---|
| base rate | 0.525 | 51.9% |
| German army model (walk-forward) | 0.520 | 53.9% |
| worldwide faction win rates | 0.519 | 53.1% |
| worldwide head-to-head, shrunk to faction (k=30) | **0.511** | **57.7%** |

The worldwide head-to-head beats the base rate (Brier −0.014, 95% CI −0.020 to −0.008) and the German model (−0.009, CI −0.017 to −0.002). It is now the page's 40K data forecast. AoS stays "even game", because it hasn't been tested yet.

## Herald backfill (2026-11-29)

Collected 113 more Tabletop Herald 40K singles events (8+ players, 1 Jul–29 Nov 2026), plus 10 that had no results, from the public rendered pages in the browser (`tools/herald_from_browser.py`). The new pairings layout has no "VS" marker, so cards are found by "Table". Battle points are read when the page shows them (42 games so far). History is now **4,863 games from 125 events** (was 1,683 games). Skipped: 79 games with a player missing from the rankings, 57 with no result, 15 conflicting.

Walk-forward over 4,652 games: base rate 50.4%, German army model 53.0% (now beats the base rate, Brier −0.003, CI −0.005 to −0.001), player ratings 58.1%, full model 59.6%. Player skill is still the strongest signal; the page doesn't use player ratings.

**Worldwide check rerun** on 2,323 German games from 1 Oct: worldwide head-to-head 57.4% (Brier 0.512), German army model 52.9% (0.522), base 50.0% (0.525). Against the German model: Brier −0.010, CI −0.015 to −0.006. Report: `reports/world_check_2026-11-29.json`.

## Lists and the odds (2026-11-29)

**Bug:** editing a list re-read the units but didn't re-run the forecast, composition or list panels. They now refresh 0.3 s after typing stops.

**Detachments, tested and not used** (`tools/det_check.py`, `reports/det_check_2026-11-29.json`): shifting the worldwide matchup forecast by worldwide detachment-combination win rates (the top 10 combos per faction, shrunk by the games each combo has) made predictions on 2,207 German games slightly worse at every weighting tried (k = 30, 100, 300; Brier +0.0005 to +0.0034, CIs include 0). The tested forecast therefore ignores detachments.

**Page list estimate (untested):** under the tested forecast, the page shows a list-adjusted number that updates live. It starts from the army-matchup forecast and shifts it on the log-odds scale, capped at ±0.45 (about ±11 points): 0.012 per point of unit-effectiveness difference versus each faction's typical unit, 0.6 × the difference in the share of the opponent's top-6 points with no answer (no unit destroys 25%+ in one activation), and 0.15 × log(OC ratio). These weights are judgement, because no game records with full lists exist to fit them. The estimate is saved with locked forecasts (`forecast_list`) and scored in the Ledger. Next step to test it: collect the published army lists for Herald events and fit the weights on those games.

## Do lists predict results? Tested (2026-11-29)

**Data:** 2,547 army lists from the logged-in Lists tab of 134 Herald events, collected through the user's own account with their permission. They are stored in `data/private/` and not committed. German app exports are read by `listparse.js` (`deGerman`). 3,476 games have both players' lists, and 3,432 of those were measured with the page's own code (`tools/featrun.js`).

**1. Page list measures** (unit effectiveness, unanswered threats, Objective Control), with the worldwide matchup forecast as the baseline, walk-forward on 3,027 scored games (`reports/list_fit_2026-11-29.json`):

| | Brier (binary) | accuracy |
|---|---|---|
| worldwide matchup | 0.2462 | 54.9% |
| + fitted list weights | 0.2469 | 55.4% |
| + hand-set weights (previous page) | 0.2479 | 54.2% |

The fitted weights come out tiny (per point of effectiveness 0.008, unanswered share 0.10, OC log-ratio −0.01) and don't help: +0.0008 Brier, CI −0.0008 to +0.0024. The hand-set weights were worse (+0.0017).

**2. Specific units** (L2-penalised logistic on unit counts A minus B, 583 units seen 15+ times, `tools/unit_presence.py`). Shrinkage was chosen on the earlier half (λ=200) and judged on the later 1,447 games only: Brier −0.0010, CI −0.0029 to +0.0010; accuracy 58.3% vs 59.0% for the matchup alone. Not reliable.

**Decision:** the page no longer shifts the win odds for list contents. It shows the test result and keeps the list factors as information about how to play. Pip is told to keep any list adjustment within 5 points and to call it judgement.

## Pip blind test on expert battle reports (2026-11-29)

Three Art of War battle reports never used before (HO-005 Salamanders v CSM, HO-006 Salamanders v Grey Knights, HO-007 Astra Militarum v CSM). Lists and missions were taken from each video's intro only; the page built its exact coach prompt in the local harness; a fresh Claude instance with no access to the transcripts answered it; a separate instance graded each answer against the full transcript. Files: `reports/pip_blind_grading_2026-11-29/`.

- Winner right 1 of 3 (data forecast leaned the same way each time; Pip moved it 1-2 points, slightly worse in Brier).
- Graded predictions: 5 hits of 15 resolvable (expected 7.5 from Pip's probabilities); 3 unresolved (a concession). Brier 0.259, coin flip 0.25.
- Decisive moments: 4 anticipated, 7 partly, 3 missed of 14.
- Main errors: default-wargear assumptions, "select one" abilities treated as all active (Abaddon), assuming early commitment by opponents. Prompt rules added for each. Also fixed in the list reader: "X leading 5 Y" now creates the bodyguard unit.
- After grading, the three games were added to playbooks.json as sources; they can no longer be used as holdout.
- Caveat: the Claude instance was not the page's own sample call (the browser pane was not signed in), but it received the identical prompt.

## Suggestions and maths upgrade (2026-11-29, evening)

- `web/unitfreq_40k.json` (built by `tools/unitfreq.js` from the private Herald lists): per army, how many of 2,547 lists take each unit, the most common loadouts per unit size, and which leaders lead which units. Counts only, no player or event data. When a pasted list gives no wargear, the page assumes the most common real loadout (at least 40% of 3+ lists) and says so.
- Dice engine (`web/calc.js`): new modifiers ap, strength, attacks, ignoresCover, lethal, sustained, dev, extraDamage fix; hand-checked in `tests/js/calc_modifiers.test.js`.
- Buffs now carry conditions (target keywords, charged, stationary, otherwise "situational"); pick-one abilities count once. Key engagements show the army's own rules plus at most one stratagem, and the defender's best defensive stratagem.
- Mission weighting: role suggestions follow what the chosen 40K primary or AoS battleplan and tactic cards score.
- Example lists (Bryan's choices, 2026-12-07): Orks Green Tide + Bully Boyz + Runt Swarm with the Warboss (Warlord) leading 20 Boyz and the Weirdboy supporting 10 Boyz; Necrons Awakened Dynasty with Imotekh (Warlord) leading the Warriors, the Technomancer supporting the Wraiths and the Plasmancer supporting the Immortals; both pass the list check at 3/3 DP. AoS: Orruk Warclans with the Big Waaagh! Army of Renown, Soulblight with Bacchanal of Blood.
- Big Waaagh!: "Orruk Warclans" joins the Ironjawz and Kruleboyz datasheets, and its formation picker offers only the Big Waaagh! Army of Renown. Pip's rules brief gives its battle traits from the rules data, names its other rules, and lists the Ironjawz and Kruleboyz battle traits with a note to check which an Army of Renown keeps.
- List check: 11th edition battle sizes (Warhammer Community, Apr 2026): Strike Force 2,000 pts / 3 DP / 4 enhancements / 3 per unit (6 Battleline); Epic Heroes once; Support units must be attached. AoS: 2,000 pts, regiments of a Hero plus up to 3 (general 4). AoS reinforced units now cost double.
- Bug fixed: units pasted without a model count were read as 1 model (points rows say "10 models"); this affected the blind-test prompts for HO-007.
- Board (`web/board.js`): the six 11th edition deployment cards as coordinates (read from Wahapedia's card images), zone gaps, objective distances, turn-1 charge and shooting reach, Deep Strike charge odds.

## Pip blind rerun after the upgrade (2026-11-29, late)

Same three games and packets, prompts rebuilt with the upgraded page but the playbooks as they were before these games were added (data.json from f944eca), answered and graded by fresh instances with the same rubric. Files: `reports/pip_blind_grading_2026-11-29/*.v2.*`.
- Predictions: 8 hits of 15 resolvable (7.4 expected; was 5 of 15 vs 7.5). Brier 0.232 (was 0.259; coin flip 0.25).
- Decisive moments: 6 anticipated, 5 partly, 4 missed (was 4 / 7 / 3).
- Rules or assumption errors found by reviewers: 3 (was 8). One came from the page (attached leaders counted as separate units), fixed.
- Winners: 1 of 3 (now the Guard game; the data forecast still leaned the wrong way in the other two).

## Player skill on top of the worldwide forecast (2026-11-29)

`tools/skill_check.py` (report: `reports/skill_check_2026-11-29.json`). Walk-forward from 2026-10-01 on 2,207 German Herald games with worldwide coverage: logit(world matchup) + b x Elo difference / 400, b refit each day on earlier games only (b about 7).
- Accuracy 63.2% vs 58.1% for the worldwide matchup alone; Brier 0.475 vs 0.512 (difference -0.037, 95% CI -0.048 to -0.025).
- The page has no player data, so it offers skill levels mapped to rating percentiles of the 874 players with 5+ games: 25th 1477, median 1502, 75th 1528, 90th 1555, 97th 1589.
- Written tournament reports (e.g. Frontline Gaming's War in the Caribbean VI report, July 2026) give the author's list, missions and scores but usually only the opponent's faction, so they suit forecast checks and lessons more than full blind tests.

## Age of Sigmar battleplan maps (2026-11-29)

`web/board.js` (`DEPLOYAOS`) holds the 12 General's Handbook 2026-27 battleplans, read from Wahapedia's battleplan map images.
Territories are snapped to a 4 x 4 grid of 15" x 11" blocks on the 60" x 44" battlefield (every block was at least 85% one colour),
and objective tokens are in inches with their type (Sun Seekers, Golden Lions, Heldenhain, Scions of the Comet). All maps are
symmetric under a half turn and the token counts match the battleplan text. Places of Power are not included.
The page computes where each player can deploy (wholly within territory, more than 9" from enemy territory), the closest starting
gap, objective distances, and per-unit turn-1 charge chances (2D6 >= gap - Move - 0.5) and reserve charges (2D6 >= 9).

## AoS real lists (2026-11-29)

779 army lists from the public list pages of the 26 Tabletop Herald AoS events already in the results data, read in the
browser (`aosLists` in `tools/herald_collect.js`), compacted in the page (`aosEncode`: unit names, regiments, Reinforced;
the handle and list name are not kept) and saved to `data/private/aos_lists_2026-11-29.json` (git-ignored).
`tools/unitfreq_aos.py` matches names to the AoS warscrolls (Scourge of Aqshy variants, "10x", "(SoA)" and plural forms
folded; Fyreslayers -> Khazalite Holds) and writes `web/unitfreq_aos.json`: 761 lists in 24 armies, with the units each
army takes, how often each unit is reinforced, battle formations, and which units sit in each hero's regiment.
Regiments of Renown and manifestations aren't counted. The page uses it like the 40K file: suggestions favour units
real lists take, and a "What real lists do" block shows formations, regiment companions and reinforcement rates.

## Tabletop Titans transcripts and weekly refresh (2026-11-29)

22 Tabletop Titans 40K 11th-edition battle reports (13 Jun - 28 Nov 2026; three short-form) were read from YouTube's
transcript panel in the built-in browser (auto-generated captions; the timedtext API returns nothing without a session
token) and saved to `data/private/transcripts_tabletop_titans/` with a `catalogue.json`. The descriptions carry no army
lists. Tabletop Titans has no AoS game under the current General's Handbook (their last AoS game is from 2024).
`docs/REFRESH.md` is the weekly refresh runbook; a weekly scheduled task follows it.

## What-if comparisons and units in real results (2026-11-30)

`web/whatif.js` compares a list with an edited copy against the same opponent by re-running the page's own maths on both
versions (activations, scoring units, OC, wounds, unit effectiveness, best answer to each enemy unit, what the enemy can
remove, turn-1 reach on the chosen deployment, mission role coverage, points and attachment problems). It reports no new
win percentage, because list contents didn't predict winners beyond the army matchup (see above).

`tools/unit_impact.py` estimates each unit's effect in real games: penalised logistic regression on 3,282 German Herald
11th-edition games with both lists, with the worldwide matchup forecast as offset, Elo difference from earlier games
(slope 6.95 per 400 points, matching the skill check) and unit copies A minus B for 801 units seen in 15+ lists. The
penalty was chosen by 5-fold cross-validated log loss (λ=100: 0.6505, against 0.6539 without units; random folds, so
this may flatter the units a little). Effects are small: the largest are about ±3 win points per copy, and no unit's 90%
range excludes zero. Output `web/unit_impact_40k.json` holds unit names and counts only. The what-if panel shows each
added or removed unit's effect and the net, labelled as weak evidence.

## Rules accuracy and stated assumptions (2026-11-30)

**Missing detachments.** The 25 blind-test lists named 11 detachments the Wahapedia export (2026-11-23) lacks. Three were faction-pack names that Codex: Orks renamed (Rollin' Deff = Blitz Brigade, More Dakka! = Shoota Boyz, Speedwaaagh! = Kult of Speed); `web/rules_extra_40k.json` maps them as aliases (used by the detachment picker and the list reader). Five are free or supplement detachments the export doesn't carry (Freebooter Krew, Equatorial Hordes, Legends of Saga and Song, Librarius Conclave, Vindication Task Force); the same file holds their rules, enhancements and stratagems, summarised in our own words with the source on each entry (Orks and Space Wolves Faction Packs v1.1, 22 Jul 2026; Librarius Conclave is the December 2024 text; Vindication Task Force is from a published review). The page merges them into the faction data and tags them [Unverified] in Pip's prompt. All 25 test lists now resolve every detachment and unit.

**Damage maths.**
- Wargear that sets a model's Wounds (storm shields, relic shields, slabshields) counts for the models that carry it, from the list's wargear or the datasheet's default loadout (Bullgryn: 3 x W4).
- Defensive auras in the defending army (Feel No Pain, invulnerable saves, -1 to hit from nearby enemies) and offensive auras in the attacking army (e.g. Ghazghkull's +1 to hit and wound) are shown as separate conditional figures ("if within 6\" of ..."), never assumed.
- The 11th-edition shorthand ("+1 to hit roll", "-1 to wound roll", "+1 AP", "+1 S", "-1 D"; about 270 rules use it) is now read everywhere the long form was.
- Wargear abilities (Scouts from an Orbital Comms Array, a Shield Dome's save) only apply when the unit carries that wargear.

**List checks.** A character enhancement taken twice and an enhancement from a detachment the army isn't using are flagged; unit upgrades ("X unit only") may repeat, and enhancements written for a named Epic Hero are allowed. Ghazghkull and Mozrog's attachment rules were checked against the current codex and are correct (neither is a Leader). Datasheets split by weapon ("Aquilon Terminators with ...") match the bare name.

**Deployment and reserves.** Each side has an optional "Deployment & reserves" box. Placements written there are facts for the analysis and the board maths (a unit stated in Deep Strike gets no turn-1 charge from deployment). Every unit that could start in reserves or a transport but isn't placed, and every unit with wargear options but no wargear in the list, is listed in the prompt as an assumption. Pip's report has a new "Assumptions" section with an alternative plan for the one or two that matter most.

## Weekly refresh (2026-12-06): collected, waiting for download

Collected in the built-in browser and held in its localStorage. Nothing was downloaded: the run was unattended and had
no way to ask first. The page data is therefore unchanged, and `data/private/` is not in the cloud workspace, so steps
4 and 6.3 of `docs/REFRESH.md` (rebuild, publish) wait for the next attended run.

- **Herald results** (`__refresh_20261206_40k`, `__refresh_20261206_aos` on tabletop-herald.com): 40K 6 singles
  events (29 Nov - 6 Dec), 103 players, 168 games; AoS 3 events (28 Nov - 5 Dec), 38 players, 57 games. Every
  pairing matched a ranked player. Players are stored only as SHA-256 prefixes of event id + name; 12 players show
  no faction.
- **Army lists** (`__refresh_20261206_lists`): 110 40K lists from 6 events and 49 AoS lists from 3 events, from the
  public Lists tab. The header line with the player's name is dropped and the list title becomes "List (N Points)".
- **Listhammer** (`__lhW_20261206` on listhammer.info): all 54 `/factions` pages (28 40K, 1,758 events, 30 Sep -
  8 Dec; 26 AoS, 377 events, 23 Sep - 8 Dec), with matchups and top detachment combinations. Player rows are not read.
- **Tabletop Titans:** the only new battle report is F01 (T'au v Genestealer Cults, 5 Dec), which is in the frozen
  fresh-game set (`docs/PREREGISTRATION_2026-12-07_fresh.md`), so its transcript was not read.

**Herald changed its site.** URLs are now `/warhammer-40000/de/tournaments/<id>` and `/age-of-sigmar/de/...` (the
old `/en/warhammer-40k/...` paths return 404), and pages are German ("Punkte:", "Tisch"). Many players have no
@handle, so `tools/herald_collect.js` misses them. This run's collector reads the `data-testid=playerInfos` cards
instead and takes faction and detachments from the army block's aria-label. `herald_collect.js` still needs
updating. AoS list dialogs now start "Grand Alliance <GA> - <Faction>" with no formation, so check `aosEncode`
before using them.

Checks: `pytest` 37 passed; 12 JS test scripts passed.

## Fresh-game baseline, AI-graded (2026-12-07)

18 new 40K battle reports from five YouTube channels (Oct 9 to Dec 5 2026; 23 approved, 4 without captions and 1 narrative mission dropped), run under a preregistered protocol (`docs/PREREGISTRATION_2026-12-07_fresh.md`). Pregame packets came from each video's intro; `tools/prompt_capture.js` built the page's exact coach prompt headlessly; fresh sessions answered and separate fresh sessions graded against the transcripts. **Claude was the grader, so this is exploratory and does not meet the human-graded release gate.** Results: data forecast 10 of 18 winners (Brier 0.263), Pip 9 of 18 (0.263), neither better than a coin flip; predictions 53 of 101 (51.7 expected); usefulness 3.28 of 5; 5 rules errors under a stricter rubric that is not comparable with the 2026-11-30 run; Pip's first option matched the real choice in 57 of 130 key decisions. Raw material is private; aggregate in `reports/fresh_validation_2026-12-07/`.

## Rules in play (2026-12-07)

`web/rules_in_play.js` computes matchup facts from the two parsed lists and the chosen deployment card, shows them on the matchup page ("Rules in play") and adds them to the analysis, game-plan and structured-plan prompts as a `RULES IN PLAY` block tagged [Maths]/[Rule]/[Mission]. The block is rules, not tournament data, so it stays in rules-only benchmark mode (`tests/js/pip_integrity.test.js`). No accuracy or coaching improvement is claimed; the fresh-game baseline (`reports/fresh_validation_2026-12-07`) is what a later blind re-run compares against.

- **Precision exposure.** For each Precision weapon profile × each enemy CHARACTER attached to a bodyguard: exact chance one activation kills it (no buffs, cover or stratagems; firing models from the page's loadout, or one model if unknown). Uses the `calc.js` kernel. 11e allocation puts CHARACTER groups last and rolls saves lowest-first, so with Precision the character takes exactly the failed saves against its own save; when character and bodyguard share every defensive value, leftover attacks resume normal allocation on the bodyguard exactly. Flagged, not computed: mixed-profile bodyguards, different Toughness or hit/wound modifiers between character and bodyguard (11e attached-unit Toughness not verified), Devastating Wounds with Precision, Blast/Cleave against mixed units, and bodyguard losses after the character when saves differ. Hand-computed fractions in `tests/fixtures/rules_in_play/precision_cases.json` are checked by `tests/js/rules_in_play.test.js` and, for the character, by `combat.py` in `tests/test_precision_parity.py`.
- **Heroic Intervention map.** `WHTactics.heroic` on roster keywords: every unit is listed with Leap to Defend (1 CP, roll up to 12") and Into the Fray (2 CP, capped at 6) except VEHICLES that are not CHARACTER or WALKER, which are listed separately. A unit whose models have Move "-" cannot be moved (core rule 02.02), so it is listed as unable to (2026-12-22); AIRCRAFT and FORTIFICATION with a Move are marked unverified. Unit abilities, detachment rules and stratagems that mention Heroic Intervention, Overwatch, counter-offensives, Rapid Ingress or the end of the opponent's Movement/Charge phase are listed as unverified faction rules to read. Only the army's chosen detachments (and stratagems with no detachment) are scanned; with no detachment chosen, all of the faction file's are, since one file such as `SM.json` holds every chapter's.
- **Reserves and turn-1 arrivals.** Deep Strike (every model needs it; since 2026-12-20 also when an enhancement in the list grants it to a keyword, such as Combat Landers for VOIDFARERS units, and every model in the unit has that keyword; a unit where only some models do is marked unverified) and strategic reserves from round 2; points on a 1" grid of model centres more than 8" from every enemy (default assumption: every enemy still wholly in its zone), strategic reserves within 6" of an edge and outside the enemy zone before round 3. First charge after arrival 10/36 (9+); "+1 to charge" ability text shows a second figure and is marked unverified, as is round-one arrival text. Units worth more than half the army are flagged as unable to start in reserves. Objectives listed are those whose 3" range touches the arrival area. Zone distances are exact (polygon and the Search and Destroy centre cut-out), all six cards tested. Terrain and base sizes are ignored.
- **Opening tempo.** Primary VP from objective control in rounds 1 and 2 for each side under each first-turn branch (one branch if the first turn is set), through `WHMission.evaluate` with the caps. Reach is the fastest on-table unit's normal moves (no Advance or reserves; Infiltrators, Scouts and stated transports count since 2026-12-22) from its zone edge to 3" of each objective. "lo" holds only objectives the enemy cannot reach first, "hi" every objective you can reach, so contested control stays a range. Event clauses (kills, actions) are listed, not scored; expansion objectives have unknown territory, so enemy-territory clauses stay unknown.
- **Secondaries.** All 18 cards in `missions_40k.json` have executable clauses from our own summaries with hand-worked examples (Fixed and Tactical). A Grievous Blow, Assassination and Bring It Down score per event, but our summary does not state the scoring window, so they return "conditional: timing unverified". Per list, the page states which cards have no legal target in the enemy list (no CHARACTERS, no W10+ models, no unit of 13+ models), which units are exposed, and which cards are board-dependent. Tactical is the assumed mode unless the user says Fixed.
- **Claim checks.** After the structured plan, the analysis, moves, game plans and predictions are scanned sentence by sentence. Flags: a character called safe/protected while a Precision row can kill it (unless the sentence mentions Precision); reserve or Deep Strike arrival in round 1 without a round-one ability; arrival within 8" or a sub-9 Deep Strike charge; Heroic Intervention by an excluded vehicle; scoring a secondary that has no legal target. Flags appear above the plan and are stored in `PLAN.rules_in_play`. These are pattern checks on wording, so they can miss contradictions; a fixture plan with each contradiction is flagged and a consistent one is not (`tests/js/rules_in_play.test.js`). `tests/js/rules_in_play_ui.test.js` checks the panel and flag box in the page markup with jsdom (structure only; jsdom does no layout). A one-off Playwright check of the rendered tables at 400px and 1280px found no page overflow, with wide tables scrolling inside their own box.

## Army breakdown (2026-12-07)

`web/army_breakdown.js` measures each list against the other and shows the result on the matchup page ("Army breakdown", next to Rules in play). The same results go into the analysis and game-plan prompts as an `ARMY BREAKDOWN` block tagged [Maths], and Pip's plan is checked against them. It uses only the two lists, the datasheets and the deployment card. It uses no tournament, player or results data, so it stays in rules-only benchmark mode (`tests/js/pip_integrity.test.js`). It makes no accuracy or coaching-improvement claim. The panel computes when it is opened, which takes about 2 seconds for two 9-unit lists in Node.

- **Exact kernel addition.** `WHCalc.toDestroy` (and `combat.steps_to_destroy` in Python) gives the expected number of attacks, or full activations, of one weapon profile needed to destroy a full-strength unit. It is a Markov chain on the same kernel as `resolve`: E[N] is the sum over k of P(alive after k). It stops at 20,000 attacks or 3,000 activations and then shows a lower bound ("+"). Effective wounds = E[N] × expected damage per step that gets through saves, counted before Feel No Pain (Wald's identity, exact). Blast and Cleave are refused, because their attack count changes as the target loses models. Six hand-computed cases in `tests/fixtures/army_breakdown/durability_cases.json` are checked by both kernels (`tests/test_army_breakdown_parity.py`).
- **Target profiles.** Every unit, attached or not, is resolved by allocation groups as described in "Core rules in the dice kernel" below: different saves, Toughness, Feel No Pain and damage modifiers between models are exact. Flagged, not computed: a composition that cannot be matched to the model count, and an attached leader with its own hit, wound or AP modifier that the bodyguard lacks.
- **Output.** Expected wounds removed from one full-strength enemy unit by one activation: all ranged weapons in one volley or all melee weapons in one volley, whichever is higher. Pistols are dropped when the model has another ranged gun, weapon variants use the best profile, and loadouts come from the page. There is no cover, no stratagems and no buffs. The one exception is a leader ability that is a single unconditional attack modifier while leading (+1 to hit or wound, re-rolls, +1 AP, Lethal Hits, Sustained Hits 1, Devastating Wounds). Other leader abilities and all auras are listed as "not quantified".
- **1 Unit swap.** For a removed and/or added unit (any datasheet of the faction), the panel shows before and after values of: output against the opponent's five highest-points units, summed effective wounds, Objective Control, Deep Strike threats from round 2 and the objectives in range on arrival (Rules in play), Precision exposure and threat (Rules in play kill chances), missing roles, and secondary-fit changes. A bodyguard's removal leaves its leaders as lone units. Outside benchmark mode the panel also shows the What-if real-results effect of the same units from `tools/unit_impact.py` (`unit_impact_40k.json`; weak evidence, no single unit clearly different from zero). The on-table rows never use it.
- **2 Role coverage.** Datasheet tags with stated thresholds, which are tags, not effectiveness claims. Anti-tank: Strength 9+ or Anti-VEHICLE/MONSTER with average Damage 2.5+. Anti-infantry: 10+ attacks at average Damage 2 or less, or Torrent, Blast or Anti-INFANTRY. Screen: not a VEHICLE or MONSTER, with 10+ models, or 5+ models at 12 points or less each. Action-doer: the page's existing keyword check. Objective holder: 8+ total OC. A role is "missing" or "thin" when the opponent's list creates the need (W10+ VEHICLE/MONSTER, units of 5+ models, Deep Strike/Scouts/Infiltrators/Move 10"+; actions and objectives are always needed).
- **3 Points efficiency.** Dealt (mean output over the enemy's units) and absorbed (mean effective wounds over the enemy's weapon profiles) per 100 points, with the points-weighted average of both lists alongside.
- **4 Key pieces.** The share of the army's mean output lost when a unit, or one part of an attached unit, is removed, including quantified leader buffs. Each row also lists unquantified abilities, auras, and secondaries whose roster fit drops to "short".
- **5 Durability.** Expected attacks and activations of every enemy weapon profile needed to destroy each unit. The enemy's firing models stay constant.
- **6 Secondary fit.** All 18 cards. For each card the page lists the "pieces" the card needs and how many it needs. Kill pieces remove 25% or more of an eligible target's wounds in one activation. For Assassination, attached characters count only through a Precision row with a 25%+ kill chance. Each card is marked no targets, short, just enough or spare, and the page shows which unit's loss makes a card short. This is roster fit, not a forecast of how often a card scores.
- **7 Threat ranges by round.** Move + longest range, and Move + charge (7", the largest distance with a 50%+ chance on 2D6, and 12" maximum). The first round each unit can be within 3" of each objective uses normal moves from the deployment-zone edge (no Advance or terrain). Deep Strike adds objectives in the round-2 arrival area. Infiltrators, Scouts and stated transports count since 2026-12-22 (see "Finishing pass").
- **Claim checks.** These run on the same plan text as Rules in play. Flags: an army said to lack a role its list has; "X can't hurt Y" when the kernel gives X a positive expected damage against Y; a unit said to reach or hold the centre or the enemy home objective in a round earlier than it can; a side said to score a card it is short of pieces for. Flags appear in `#ab-claims` and are stored in `PLAN.army_breakdown`. They are wording patterns, so they can miss contradictions. A fixture with each contradiction is flagged and a consistent one is not.
- **Tests.** `tests/js/army_breakdown.test.js` checks every metric against values worked by hand from `tests/js/fixtures/ab_roster.js`. `tests/js/army_breakdown_ui.test.js` checks the panel, swap controls and claim box in the page markup with jsdom. A one-off Playwright render of the panel with the page CSS at 400px and 1280px found no page overflow; wide tables scroll inside their own box.

## Attack calculator (2026-12-07)

`web/attack_calc.js` is a section of the Tactical decision planner. The user picks an attacking army, a unit, shooting or melee, a target in the other list, and how many models use each weapon. The page shows three columns from the exact kernel (`WHCalc.resolve`, one activation): the base attack, the attack with buffs, and the attack with buffs and enemy debuffs. Each column gives expected damage, expected models destroyed, the chance of destroying at least half the models, the chance of destroying the unit, and the unsaved wounds per weapon, and lists what was applied. No AI, tournament or player data is used, and the calculator makes no claim that a buff or debuff is legal at a given moment.

- **Base.** The weapon profiles against the target's datasheet, including the target's own always-on modifiers that the kernel already reads (Stealth, −1 to be hit or wounded, Feel No Pain, −1 Damage, Halve Damage, and its attached leaders' versions).
- **Buffs.** These are the attached leaders' unconditional attack modifiers, read from their datasheets as in Army breakdown. They apply only when the bodyguard's weapons are selected. The user can also tick buffs: +1 to hit, +1 to wound, re-roll hits or wounds (1s or all), critical hits on 5+, +1 AP, +1 Strength, +1 Attack per model, +1 Damage, Lethal Hits, Sustained Hits 1 or 2, Devastating Wounds, Ignores Cover, remained stationary (Heavy), charged (Lance), and within half range (Melta, Rapid Fire). Conditional leader abilities are listed as not modelled. Army, detachment, stratagem and aura effects are not read automatically.
- **Enemy debuffs.** The user can tick −1 to be hit, −1 to be wounded, benefit of cover (ranged only: BS worse by 1), worsen AP by 1, −1 Damage, Halve Damage, Feel No Pain 6+/5+/4+ and an invulnerable save of 6+ to 3+. Per core rules 02.02.01 modifiers are cumulative: hit and wound roll modifiers are added up and then capped at ±1, ticked −1 Damage and worsened AP stack with the datasheet's (AP never worse than 0, Damage never below 1). Feel No Pain and invulnerable saves do not stack: the better one is used. Debuffs apply to every model of a mixed unit.
- **Indirect shooting (10.07).** A tick for Indirect Fire weapons: the target has the benefit of cover, hit re-rolls are not allowed, and only unmodified 6s hit, or unmodified 4+ when the unit stayed stationary and the target is visible to a friendly unit (second tick).
- **Weapons.** Shooting uses every ranged profile at its loadout count, with only the best variant of a weapon (such as standard or supercharge) selected. In melee each model fights with one weapon, so the unit's models go to the strongest profiles first, up to each profile's loadout count. Extra Attacks weapons come on top. If the user selects more melee weapons than a unit has models, the page shows a warning.
- **Targets.** These follow Army breakdown's rules (allocation groups, below). For a unit with more than one group the page shows the groups in the order used and how the order was chosen. Precision is not applied in this calculator (attacks go to the bodyguard first; the Rules in play panel covers Precision). Target abilities the page could not apply and weapon abilities the kernel does not model are named under the result. On the three development matchups (HO-005 to HO-007) no target is flagged.
- **Tests.** `tests/js/attack_calc.test.js` checks every scenario against values worked by hand from `tests/js/fixtures/ab_roster.js`. `tests/js/tactical_ui.test.js` drives the panel with jsdom at 400px and 1280px. A Playwright check with the real rules bundle (Astra Militarum against Chaos Space Marines) found no script errors and no page overflow at either width.

## Core rules in the dice kernel (2026-12-07)

`web/calc.js` follows the 11th edition core rules read from Wahapedia (core rules and rules appendix, read with Bryan's OK on 2026-12-07; nothing from them is stored in git). What the code does, with the rule numbers:

- **Allocation groups (05.03, 05.04, 05.04.01).** `parseTarget` gives a unit with more than one model profile a `perModel` list: each model's W, T, Sv, InSv, Feel No Pain and damage modifiers, its group (one per CHARACTER model, one for all other models with the same W, Sv and InSv) and whether it is a bodyguard model. All save dice of a weapon are rolled together and applied from the lowest result, each to the current group; a die inflicts damage if it is a 1 or below both the InSv and the Sv after AP. The kernel goes through the faces 1 to 6: with r dice left, the number showing face f is Binomial(r, 1/(7−f)). Models that differ only in W use the single-profile kernel, which is the same computation.
- **Allocation order.** Non-CHARACTER groups first, CHARACTER groups last; a wounded model's group stays first. Otherwise the order is the defender's choice: `resolve` tries every distinct order and keeps the one with the least expected damage, fixed for the activation. `toDestroy` uses the order with the least expected damage from one activation of that weapon. This is the page's stated assumption about the defender, not a rule.
- **Toughness (05.02.01, 19.02).** Wound rolls use the highest T among bodyguard models on the battlefield, or among all models when none is left. Each weapon is resolved separately for each Toughness the target can have at that point of the volley.
- **Mortal wounds (06.02, 24.10).** Devastating Wounds: mortal wounds equal to D after the normal damage, one model at most per critical wound, non-CHARACTER models first. Feel No Pain "against mortal wounds" applies to these only.
- **Lethal Hits (24.23)** is a choice: with Devastating Wounds the kernel resolves both choices and keeps the one with more expected damage, and says so.
- **Attached units.** `attachedTarget` joins the bodyguard and its leaders into one target: bodyguard groups, then the leaders' non-CHARACTER models (such as Geminae Superia), then one group per CHARACTER model. In a CHARACTER unit with several model profiles only the EPIC HERO model, or the model named like the unit, is a CHARACTER model; if none can be told apart, every model is.
- **Defensive abilities.** `parseDefence` reads the datasheet and attached leaders sentence by sentence. Applied: −1 to be hit (melee, ranged or both), −1 to be wounded (also only by attacks with S greater than T), worsen AP by 1, −1 Damage, halve Damage, Feel No Pain (and against mortal wounds only), Stealth. "While this model is leading a unit" and "While a <KEYWORD> model is leading this unit" are settled from the attached leaders. Not applied and named in `notModelled`: any other condition (if, while, within, until, once per battle, a choice), psychic-attack-only effects, effects on one model type, auras and wargear abilities (only if equipped). Before this change any "Feel No Pain X+" text anywhere in the abilities applied to the whole unit, including "against mortal wounds" and conditional cases.
- **Weapons.** Hit and wound roll modifiers sum and cap at ±1; BS/WS modifiers (cover) are not capped but BS stays 2+ to 6+. AP improvements and worsening add up, AP never worse than 0. Each model fights with one melee weapon, Extra Attacks on top (04.01, 24.11). A model that is not a MONSTER or VEHICLE shoots either its Pistol/Close-quarters weapons or its other ranged weapons (24.07); Army breakdown uses the other weapons. Weapons with no attacks or no damage (A 0, D "-") are skipped. Sustained Hits and Rapid Fire may be dice values. Abilities the kernel does not model are named by `WHCalc.notModelled` (in the current bundle: Conversion, C'tan Power, Plasma Warhead, Reverberating Summons, Impaled, Harpooned, Hooked, Psychic Assassin, Overcharge, Linked Fire). Hazardous and One Shot do not change one activation's damage to the target.
- **Composition matching.** Model profiles are matched to composition lines with singular words (Guardsmen = Guardsman), profiles naming several models ("Combat Servitors and Gun Servitors"), "OTHER MODELS", "One of the following" alternatives, and one remaining line paired with one remaining profile. Across the 1,484 40K datasheets in the 2026-11-23 bundle, 12 unit sizes in 9 units stay flagged because the size fits more than one composition (such as 0-1 Exarch with 5-10 Spectres).
- **Checks.** `tests/js/calc_groups.test.js` compares the group kernel with a brute-force enumeration of every dice outcome done the way the rules read (saves 3+ then 5+, an invulnerable group, D3 damage with Feel No Pain on one group, Toughness changing between weapons), and checks composition matching, the Lethal Hits choice, defensive-ability parsing and weapon flags. A Node run over every 40K datasheet in the bundle (all point sizes) found no errors and resolved every one of the 112 mixed-profile unit sizes in under 1.4 s for a 33-model volley plus a to-destroy chain. With the real bundle, Army breakdown takes about 4 to 9 s on the development matchups (about 1 to 3 s before, when mixed units were skipped).

## How each list functions (2026-12-07)

`web/army_profile.js` measures each list on its own, with no reference to the opponent, for the "How this list functions" part of Pip's game-plan cards. The measures go into the game-plan, analysis and structured-plan prompts as one `LIST PROFILE` block per army tagged [Maths], and the cards show them under "What the page measured in this list" before Pip is asked. It uses only the list and its datasheets: no tournament, player or results data, so it stays in rules-only benchmark mode. 40K only. It makes no accuracy or coaching-improvement claim.

- **Reference profiles.** Damage is measured against three generic targets: light infantry (10 models, T3, Sv5+, W1), elite infantry (5 models, T4, Sv3+, W2) and armour (1 model, T10, Sv3+, W12). Durability is measured against two generic weapons: small arms (BS3+, S4, AP-1, D1) and anti-tank (BS3+, S12, AP-3, D6). They are not any faction's units and are stated on the page and in the prompt.
- **Measures.** These use Army breakdown's code and conventions: one activation, better of shooting or fighting, quantified leader buffs only, no cover, stratagems or detachment rules. Per unit: points and share, expected wounds removed from each reference target (shooting and melee), effective wounds soaked from each reference weapon (through saves, before Feel No Pain, overkill included), Move, shooting and 50% charge threat, role tags, reserves and Scouts/Infiltrators. Per list: shooting share of the summed shooting and fighting volleys; the three units with the largest average share of the list's output; kill pieces per reference (25%+ of its wounds in one activation); Deep Strike/reserve, embarked, Scouts/Infiltrators and Move 10"+ units; action-doers, screens and OC 8+ holders; attached leaders with quantified and unquantified buffs, and auras (named, not quantified).
- **Pip.** The game-plan schema has an `identity` per army: `summary`, `engine` (unit and its standing job) and `principles` (how to pilot the list). The prompt asks for it from the list's own units and profile, without mentioning the opponent. Everything else on the card stays about the matchup.
- **Claim check.** Under each identity: an `engine` unit that is not in the list; the opponent's faction named (the player's own faction name removed first); "gunline" or "shooting army" when shooting is under 40% of the measured split, "melee army" when melee is under 40%; a role said to be missing that the list has by its datasheet tags. Wording patterns, so they can miss contradictions.
- **Tests.** `tests/js/army_profile.test.js` checks the measures against values worked by hand from `tests/js/fixtures/ab_roster.js` and each claim-check case. `tests/js/army_profile_ui.test.js` renders the cards from the real page script with jsdom at 400px and 1280px. `tests/js/pip_integrity.test.js` checks the schema and that the profile reaches the prompts in benchmark mode. A one-off Playwright check of the page with the real rules bundle (a 21-unit Orks list and a 15-unit Necrons list) found no page overflow at 400px or 1280px; the unit table scrolls inside its own box.

## Age of Sigmar tools (2026-12-07)

`web/aos_play.js` (`WHAoS`) gives Age of Sigmar the tools that were 40K-only: the attack calculator, Army breakdown, Rules in play, the tactical planner's checks and the list profile behind Pip's "How this list functions". The page picks the AoS version when the game is AoS; the 40K modules are unchanged. AoS core rules were read from Wahapedia's AoS 4th edition core rules and glossary pages with Bryan's OK on 2026-12-07; nothing from them is stored in git beyond our own one-line summaries.

- **Dice kernel fixes (`web/calc.js`).** Before this change the AoS path had no tests and three errors: Crit (Mortal) was treated as a wound-roll effect (it is on the hit roll: mortal damage equal to Damage, no wound or save roll); normal damage did not carry over between models (in AoS all damage points do); Anti-X (+1 Rend) and Charge (+1 Damage) were ignored. Now also: critical hits on 5+, a Crit ability granted to weapons that have none, save bonuses with the net save modifier capped at +1 (Rend uncapped), Anti-charge against a unit that charged. Hit and wound modifiers cap at ±1, unmodified 1s fail, wards roll per damage point (mortal damage too).
- **Units.** Every model uses every weapon (AoS warscrolls have no one-weapon rule); variants such as "Aimed Shot / Hasty Shot" are alternatives and only the better one is used. A CHAMPION's weapons get +1 Attacks (its Companion weapons only on a BEAST). Points: warscroll cost, doubled for a reinforced unit. Passive defensive abilities read exactly: "Subtract 1 from hit/wound rolls for [shooting|combat] attacks that target this unit." Other defensive abilities are listed by name.
- **Battle formation.** Applied in the attack calculator only when the text has one of three exact shapes: +1 to hit/wound for combat/shooting attacks by friendly KEYWORD units [that charged in the same turn]; +1 Rend for melee/ranged weapons of KEYWORD units [that charged]; Companion/melee/ranged weapons of KEYWORD units have Crit (X). Bacchanal of Blood's +1 to wound for VAMPIRE units that charged is read this way. Clauses with other conditions (range, objectives, triggers) and every Army of Renown battle trait (Big Waaagh!) are listed, not applied.
- **Attack calculator.** Base (warscrolls only), with buffs (formation + ticked: +1 hit, +1 wound, re-rolls, crits on 5+, a Crit ability, +1 Rend, +1 Attack, +1 Damage, attacker charged, target charged), and after debuffs (−1 to be hit, −1 to be wounded, +1 save, cover, ward). Companion weapons ignore friendly hit-roll modifiers unless the ability names Companion weapons. Cover is −1 to hit unless the target charged or has FLY.
- **Army breakdown.** Per unit against every enemy unit at full strength: expected damage of one SHOOT or FIGHT (better of the two), mean per activation and per 100 pts, best target by points removed (share of Health removed, capped at 1, times its points), kill pieces (25%+ of a target's Health), effective wounds against two reference attacks (15 attacks 3+/3+ Rend 1 D1; 4 attacks 3+/2+ Rend 2 D3, the unit review's AoS references), role tags (stated thresholds), Move + range and Move + 7" charge reach, turn-1 charge odds across the battleplan's deployment gap, and unit swaps.
- **Rules in play.** Battleplan scoring and twists, priority and underdog rules from `missions_aos.json`, core commands, and for each army: STRIKE-FIRST/STRIKE-LAST sources, Crit (Mortal) weapons and mortal-damage abilities, wards to get through, Charge and Anti weapons, Shoot in Combat, reserves, redeployment, healing, FLY, casters, the battle formation (applied or not), battle tactic cards and turn-1 charge odds. Pip's plan is checked for STRIKE-FIRST, ward and reserve claims about units that have no such rule, and for role and "can't hurt" claims against the breakdown.
- **List profile.** One list against three generic AoS references (20 models Save 5+ Health 1; 5 models Save 3+ Health 2; a Monster Save 4+ Health 16) and the two reference attacks. Goes into Pip's prompt as LIST PROFILE for the identity, with the same identity claim check as 40K.
- **Tactical planner (AoS).** Branches from the warscrolls (reserve, redeployment, FLY), charge odds (2D6 or 3D6, ±1, ending within 1/2"), and two options scored by the battleplan's standard objective clauses and battle tactics (5 VP each); other clauses are shown as needing the players' judgement.
- **Not modelled.** Manifestation warscrolls, terrain other than the cover tick, regiment abilities, heroic trait and artefact sentences outside the shapes below (see "AoS enhancements and the wider effect reader"), and any spell, prayer, aura or trait sentence that is not one of the shapes under "Age of Sigmar magic" below. Abilities on the attacker or target that the page does not apply are named under each result.
- **Tests.** `tests/js/aos_calc.test.js` checks the kernel against hand-worked values; `tests/js/aos_play.test.js` checks every tool against `tests/js/fixtures/aos_roster.js` (synthetic warscrolls); `tests/js/aos_ui.test.js` drives the attack calculator and the AoS planner with jsdom at 400px and 1280px. A Playwright check with the real rules bundle (the AoS example: Orruk Warclans Big Waaagh! with Kragnos against Soulblight Gravelords Bacchanal of Blood) found no script errors and no page overflow at either width.

## Age of Sigmar magic: spells, prayers, auras and battle traits (2026-12-09)

`web/aos_magic.js` (`WHMagic`). Rules from the Magic section of Wahapedia's AoS 4th edition core rules page (read with Bryan's OK, 2026-12-09); only our own summaries are stored.

- **Dice.** Casting: 2D6 equal to or above the casting value; two unmodified 1s are a miscast (fails whatever the modifier). Unbinding: one attempt per casting roll by an enemy WIZARD within 30", 2D6 that must exceed the casting roll; the page assumes the attempt is made whenever the other army has a WIZARD. Chanting: D6; an unmodified 1 fails and loses D3 ritual points; otherwise the priest answers if the roll plus banked points reaches the chanting value (points reset), else banks the roll. Over several turns the page uses that policy (answer when possible, otherwise bank); Sacred Rites and chanting other prayers in between are not modelled. Banishment: 2D6 plus 1 per extra enemy manifestation. All exact enumeration; casting and chanting modifiers have no cap in the core rules.
- **What each army knows.** Warscroll spells and prayers of its WIZARDS and PRIESTS; the spells and prayers of the lores named in its list ("Spell Lore - X", "Prayer Lore: X" or the lore's name on a line); an Army of Renown's own lores. Casting and chanting values of lore spells come from the rules data. Bundles compiled from the 2026-12-20 export carry warscroll casting and chanting values (ability `cv`, from the export's `points_type` Spell/Prayer and `points` columns; Command rows give `cost`) and WIZARD/PRIEST power levels (unit `params`, from the keyword `parameter` column). On an older bundle the page says a value is missing, and the user can type one in the attack calculator.
- **Effects read.** Each Effect sentence is read only if it is one of these shapes, after removing a duration ("for the rest of the turn", "until the start of your next turn"), "If the target is a friendly/enemy X unit", other "If/While" conditions (kept and shown) and an aura range ("while they are wholly within N\" of this unit"): ±N to hit/wound rolls for attacks made by (or for the attacks of) a unit; ±N to hit/wound/save rolls for attacks that target a unit; ±N to save rolls for a unit; ±N to the Attacks, Rend or Damage of a unit's melee/ranged/Companion weapons; a unit has WARD (X+); weapons have Crit (2 Hits/Auto-wound/Mortal); re-roll hit or wound rolls; STRIKE-FIRST/STRIKE-LAST; Heal (N); inflict N/D3/D6 mortal damage; roll dice per model, per point of Health (with a maximum) or a fixed number, N mortal damage per X+ (or per 6); "on a X+, mortal damage equal to the roll"; and the same with "If the casting/chanting roll was N+" (an upgrade the page shows but does not average). Anything else is counted as "not modelled" and named in Rules in play. On the 2026-11-22 export, 98 of 279 spells and prayers have at least one effect the page applies (attack modifiers or averaged mortal damage); 33 of 212 aura abilities change attacks.
- **Attack calculator.** A "Spells, prayers, auras and battle traits" box lists every read effect that can change the chosen attack: the attacker's own buffs and its spells on the enemy, the defender's spells and prayers on the attacker, auras of both armies (matching the keywords they name, e.g. "BLOODBOUND INFANTRY" needs both keywords) and battle traits, formation and Army of Renown clauses the formation reader did not already apply. Nothing is ticked by default except an unconditional, always-on battle trait for friendly units. The attacker's ticks go under "With buffs", the defender's under "debuffs"; Companion weapons ignore the attacker's own hit modifiers unless the effect names Companion weapons. A weighted line gives expected damage and destruction chance averaged over whether each ticked spell or prayer goes off (independent rolls; a prayer starts with no banked points); it is withheld when a ticked spell has no casting value. Kernel change in `calc.js`: negative Attacks and Damage modifiers floor each roll at 1, and Rend can't go below 0 (core rules: characteristics can't be modified below 1, except Rend to 0).
- **Rules in play and Pip.** For each army: wizards and priests, lores, enemy unbinders, every spell and prayer with its casting or chanting value, cast chance alone and against one unbind (prayers: this turn and within 3 turns of banking), the effects the calculator applies, expected mortal damage after wards on the best enemy target if it goes off, strike order and healing, the count of sentences not modelled, manifestations it can summon (M11, 2026-12-20: each with its set-up range, banishment value and the chance one enemy attempt removes it, how many enemy WIZARDS and PRIESTS can try, its Move, its parts, what the five-round replay plays from its warscroll and the abilities it does not model; a SUMMON spell whose warscroll is not in the rules data says so; prompt version pip-tactical-16), auras with ranges, and the traits offered in the calculator. The same lines go into Pip's RULES IN PLAY block. Claim check: Pip saying a unit casts or unbinds when it has no WIZARD keyword, chants without PRIEST, or banishes with neither, is flagged. Magic claim checks (M14, 2026-12-20): a percentage given right after a named spell, prayer or SUMMON spell that is more than 5 points from every exact figure the page shows for it (cast, if unbind is tried, answered this turn, within 3 turns); a manifestation said to hold, claim, contest or score an objective or marker (manifestations are not units); unbinding a named prayer; and a banish chance for a named manifestation more than 5 points from the page's exact single-attempt figure. Names are matched exactly and a sentence with a negation is skipped, so these checks miss paraphrases.
- **Odds table and Rule checks.** Casting values 5–10 (cast, +1, against one unbind, both) and chanting values 3–8 (this turn, +1, within 2 and 3 turns) in the AoS odds table and Rule checks; Rule checks also has a casting/chanting check with a modifier, an unbind attempt at −1/0/+1, banked ritual points and turns.
- **Tests.** `tests/js/aos_magic.test.js` checks the dice maths against hand-worked values, every effect shape, lores and Army of Renown lores, options for one attack, the calculator columns and weighted line, the kernel floors and the claim check, from synthetic warscrolls. `tests/js/aos_ui.test.js` and `tests/js/odds_table_ui.test.js` drive the new boxes with jsdom at 400px and 1280px. A Playwright check with the real rules bundle (the AoS example, Soulblight with Lore of Undeath) found no page overflow at 400px or 1280px.

## AoS core rules and commands (2026-12-17)

Read from Wahapedia's AoS 4th edition core rules page in a browser with Bryan's OK (first given 2026-12-07): the Commands 2026-27 section, start of battle round, turn phases and fighting, combat range, movement and charge abilities, strike order, weapon abilities, Guarded Hero, objectives and the Army Composition 2026-27 section. Only our own summaries are stored.

- **Core rules for Pip** (`web/ground.js`, `CORE_RULES_AOS`). AoS prompts used to get no core rules block at all (`coreRules()` returned an empty string for AoS). They now get a summary like the 40K one: priority roll and double turns, the underdog, CP, the ability sequence, combat range, moves, charges, fighting order, the attack and damage rules the kernel uses, weapon abilities, Guarded Hero, healing, objective control (no tie-break) and army composition. Prompt version pip-tactical-10.
- **Commands** (`web/aos_commands.js`, `WHAoSCommands`). All ten commands with CP cost and timing. The page used to list seven, without Rally, Magical Intervention and Power Through. Exact odds: Rally (6 dice at 4+, binomial; chance to heal all damage, return 1 or 2 models, expected Health restored spending points on whole models first), Redeploy (D6"), a run against At the Double (Move + 6"), Counter-charge and Forward to Victory (2D6 ending within 1/2", re-roll), Power Through (eligibility: charged, target Health lower; D3 mortal damage after a ward; chance to finish the remaining Health) and Magical Intervention (the casting or chanting check at −1, from `aos_magic.js`). CP budget: 4, +1 underdog, +1 fewer auxiliary units. Covering Fire, All-out Attack and All-out Defence change attack rolls and are left to the attack calculator.
- **Rule checks and Rules in play.** A "Command checks" box under Rule checks (AoS). Rules in play and Pip's RULES IN PLAY block list the ten commands, the CP rules and, for each army, Power Through candidates (melee units with more Health than some enemy unit), Rally targets (multi-model units, with points per model) and Magical Intervention casters.
- **Not modelled.** Positions, visibility and terrain for Redeploy, Covering Fire's closest target and Power Through's move. The five-round replay plays two commands (see "AoS commands in the five-round replay").

### AoS commands in the five-round replay (2026-12-17, extended 2026-12-18)

`web/round_game.js` tracks AoS CP when `cfg.commands` is not `false` (the default). At the start of each battle round each side gets 4 CP, +1 if it has fewer VP than the other side, +1 if it has fewer auxiliary units (entries under an "Auxiliary Units" header); unspent CP are lost. Each command is used at most once per army per phase, and a unit is picked for at most one command per phase. Frames carry `cp` and `spent` (the CP ledger for that turn: side, command, cost, phase), and the viewer lists command events under "Command, transport and reactions".

The replay spends CP by fixed rules, not by a search. Optional commands are used only while the side keeps 1 CP afterwards; Forward to Victory and Power Through may spend the last CP.
- **Rally** (each hero phase, both sides): the friendly unit not in combat with the most wounds missing rolls 6 dice; each 4+ heals 1 on the damaged model first, then returns slain models at Health points each. Returned models stay with the group's position.
- **Redeploy** (enemy movement phase): the unit closest to a marker it is not on (within 9″) moves D6″ toward it, never into enemy combat range. It counts as a RUN ability, so that unit cannot use Covering Fire or Counter-charge in the same turn.
- **Covering Fire** (enemy shooting phase): the highest-points ranged unit not in combat shoots the closest visible enemy in range at −1 to hit.
- **Counter-charge** (2 CP, enemy charge phase): the melee unit not in combat with the shortest charge (7″ or less) charges as in its own charge phase.
- **Forward to Victory**: re-rolls a failed charge roll (`reroll` on the charge event).
- **All-out Attack / All-out Defence**: the first attack of each shooting or combat phase. All-out Attack gives +1 to hit, and the attacker is −1 to save for the rest of the turn. All-out Defence gives the target +1 to save against that attack.
- **Power Through** (end of turn): a unit that charged picks the enemy in combat with it that has lower Health and the fewest wounds left, and deals D3 mortal damage (ward rolls apply, kills count for scoring). It then moves up to its Move toward its marker, along the route, only while it ends within combat range of a unit it was fighting and outside the range of any other enemy; otherwise it stays.

Magical Intervention is played only with spells on (see the AoS magic sections). **Run moves** (M13, 2026-12-20; rule as in the page's core rules summary, `CORE_RULES_AOS`: Move + D6, never into combat, and a unit that ran cannot charge or shoot that turn): in its movement phase a group without ranged weapons runs when its normal move leaves it short of control range (3″) of a marker its army does not hold, Move + 6 would reach that range, and no enemy unit is within 12″ of where a normal move would end (it might charge instead). The run roll is seeded like other dice. At the Double (1 CP, Move + 6 instead of the roll, keeping 1 CP like other optional commands) is used when the roll needed is 4 or more. Orders you give a group are never turned into runs. The move log says the roll, what was needed and whether it reached control range; `runs:false` turns runs off (and At the Double with them). Every AoS replay's checks state the policy. `commands:false` restores the old replay. Tests: `tests/js/round_aos_commands.test.js` (seed sweeps over two synthetic armies), `tests/js/round_decisions.test.js`.

### AoS reserve arrivals in the five-round replay (2026-12-19)
`web/aos_reserves.js` (`WHAoSReserves`), opt-in under **Terrain and rules**: "Bring declared reserves on with their warscroll’s set-up ability", with an earliest arrival round (1, 2 or 3; default 2). Units are declared in reserve in the Deployment & reserves box, as before.
- **Core rules** (Wahapedia aos4 core rules 24.0 and 24.1, read 2026-12-19, our summary): a unit set up in any phase other than deployment cannot use MOVE abilities in that turn's movement phase, so an arrival makes no normal move but may still charge; units set up in reserve by a DEPLOY ability that are still in reserve at the start of the fourth battle round are destroyed. The replay applies both. A rule that says its units are "not automatically destroyed at the start of the fourth battle round" is honoured.
- **How a unit goes into reserve**: its own warscroll ability ("Set up this unit in reserve ..."), or a battle trait or the chosen formation's rule that can pick it. Keyword picks are checked: "a friendly non-MONSTER STORM HOST unit" needs every keyword and none of the non- ones; "X or Y" takes either.
- **How it arrives**: a Movement Phase set-up ability on the warscroll or in the army's applicable faction rules that names the reserve's location ("in the Celestial Realm") or is named in quotes by the reserve ability. Four shapes are read: wholly within N″ of a battlefield edge, anywhere, wholly within enemy territory (each more than M″ from all enemy units), and wholly within N″ of another unit, which is flagged and not placed (faction terrain such as Gnawholes is not on the replay board). Arrivals in other phases are flagged. A unit with no readable arrival stays off the board with the reason in the checks.
- **Placement**: one point per group on a 1″ grid that meets the shape, at least 2″ from friendly groups, on a valid route, aimed at the nearest marker the side does not hold (enemy-held first). "Add 1 to charge rolls" on an arrival ability is applied on the turn of arrival since 2026-12-22. Limits on how many units may wait in reserve are listed as checks, not enforced.
- **Coverage** on the 2026-11-22 export (private bundle, not in git): 215 warscrolls can be put into reserve by their own or their army's rules; 135 arrive with a read shape (98 of them Stormcast Eternals' Celestial Realm), 71 need a Gnawhole or Cursed Sepulchre and 9 have set-ups the reader does not take.
- Tests: `tests/js/aos_reserves.test.js` (synthetic warscrolls and traits).

### AoS reminders, deployment branches for Pip and unmapped export columns (2026-12-19)
- **Reminders phase jumps (2026-12-22 fix)**: the 40K phase sections are `#rm-ph-<phase>`. The "Always on" section used to be `#rm-aura`, the same id as the "Always-on rules" checkbox, so its jump link scrolled to the checkbox. `tests/js/page_ids.test.js` checks that the page's ids are unique.
- **Reminders (AoS)**: a whose-turn filter (Your turn, Opponent's turn, Both), Recall before reveal, Show full text, and "Used this game" ticks for once-per-battle rules, as on the 40K side. Whose turn comes from what the page knows: core commands' timing ("enemy movement phase" is the opponent's turn), battle tactics and battleplan scoring (end of your turn), and ability text that names "your ... phase" or an enemy phase. The compiled export keeps an ability's phase but not "Your", "Enemy" or "Any", so every other reminder shows under both with a Check timing chip, and the header says how many.
- **Pip's deployment block (AoS)**: "Deployment, reserves and wargear assumptions" was 40K-only. AoS prompts now list each unit that could start in reserve by its own or its army's rules, with its arrival set-up when read (`WHAoSReserves`), as branches to evaluate, and the core rules 24.0-24.1 summary. No wargear line for AoS.
- **Rules compiler, Regiments of Renown** (2026-12-22): the export gives a Regiment of Renown's points and abilities on one "virtual" row in its home faction, and an empty row with the same name in each other army that may take it. `build_aos` gives every army's row the home row's points, abilities and `home` (the home faction's name), keeping the row's own keywords, and adds the home faction's own row. 2026-12-20 export: 81 regiments, 682 rows in 27 armies; Heroes of The Jade Abbey has no points. Test: `tests/test_rules_build_aos.py`.
- **Rules compiler**: `build_aos` keeps any non-empty ability column it does not map (for example casting values or timing details) under `more`, cleaned. The page shows these as "Also in the rules export" on AoS reminder cards and does not interpret them until their meaning is checked against the export. Takes effect at the next compile; the current bundle has none. Test: `tests/test_rules_build_aos.py`.

### AoS strike order, healing and charge modifiers in the replay (2026-12-20)
- **Strike order** (M5, core rule 19.0 read 2026-12-20): STRIKE-FIRST units in combat fight before all others (then the active player picks next), STRIKE-LAST units only once no other unit in combat is left to fight, and a unit with both counts as having neither. Sources: a warscroll ability that gives the unit STRIKE-FIRST or STRIKE-LAST with no condition (1 on the 2026-11-22 export), and spell or prayer effects ("the target has STRIKE-LAST for the rest of the turn"). The fight log says when the order applied.
- **Healing** (M6, core rule 21.0: Heal (X) removes X damage points): spells and prayers whose effect heals their friendly target or the caster (chosen only when no damage spell has a target, on the most damaged eligible unit; policy), and manifestation abilities that heal a friendly unit within a range (most damaged) or the manifestation itself, in the phase the warscroll names. Healing only removes damage points from the damaged model; it never returns a slain model.
- **Charge modifiers** (M7): charge-roll auras on warscrolls with no Declare step and no condition (5 on the export, e.g. "Add 2 to charge rolls for friendly GITMOB CAVALRY units while they are wholly within 12″ of this unit"; the effect reader now keeps the keyword phrase), charge clauses of spells and prayers on their target or the caster, and manifestation charge auras. The charge log shows each modifier and the total; Forward to Victory re-rolls keep the modifier. No cap is applied (none was read).
- Tests: `tests/js/round_aos_strike.test.js`, `tests/js/round_aos_spells.test.js`, `tests/js/round_aos_manifest.test.js`.

### AoS magic decisions and comparisons in the replay (2026-12-20)
- **Replay without it** (M3): each step lists "Your magic this turn" (spells, prayers, summons and banishes, including Magical Intervention) with a button that replays the game without that attempt in that turn, same dice otherwise. The caster then makes its next-best attempt. Engine: `cfg.decline` entries naming the spell, the SUMMON spell or "Banish Manifestation"; the frame's spent list shows it as declined at 0 CP.
- **Compare lores** (M4) under "Decision to test", with spells on: one comparison per other spell, prayer or manifestation lore your army can take (its own and the universal manifestation lores), in place of the one in your list (`cfg.lores.own`). "Test six pairs" runs it over the usual seeds and first players.
- **Your magic off vs on** (M15): the same comparison with all of your spells, prayers, summons, banishing and Magical Intervention off (`cfg.ownMagic:false`); your opponent keeps theirs.
- Tests: `tests/js/round_aos_plans.test.js`, `tests/js/round_aos_spells.test.js`.

### AoS Magical Intervention and odds before rolling in the replay (2026-12-20)
- **Magical Intervention** (with spells and commands on): in the active army's hero phase, after its spells, the other army may spend 1 CP (keeping 1 CP, like the other optional commands) for one WIZARD or PRIEST to cast, chant or banish as in its own hero phase, at −1 to the casting or chanting roll (the command as summarised in `aos_commands.js`; the banishment roll is not changed). Replay policy: the first WIZARD or PRIEST in id order that can banish an enemy manifestation (not summoned this turn) or whose best spell or prayer has at least a 40% chance at −1; if it then has nothing to cast or target, the CP is not spent. Unbinding, miscasts and ritual points work as in the hero phase; "Replay without it" declines it like other commands.
- **Odds before rolling**: every cast, chant and summon event now states its chance before the dice (cast, or cast and not unbound when an enemy WIZARD is within 30″; answered this turn for prayers, with ritual points), and the event carries `odds`. Banish events already gave theirs.
- Tests: `tests/js/round_aos_spells.test.js`.

### AoS battle tactics in the five-round replay (N5, 2026-12-20)
`web/aos_tactics.js` (WHAoSTactics) checks the General's Handbook 2026-27 battle tactics from the replay's position, for the cards each army names in its battle tactic box (up to 2). Rules (Wahapedia General's Handbook 2026-27 page, read 2026-12-20): at the end of each of your turns you can complete 1 tactic on each card, Affray before Strike before Domination; you must complete one when its conditions are met; 5 VP each; none in a turn you seized the initiative (the replay counts a side that goes first in a round after going second in the last as seizing; the 11-VP limit is not checked). 15 of the 18 tactics are judged; Master of Arms (damage in 3 phases) and the two hideout tactics are not, and the award names them as not judged, so a Blazing Onslaught card stops at its first tactic. Readings (in every run's checks): wholly within/outside from the group's centre; a large battlefield quarter is one of the four quarters split by the centre lines; contesting is within 3″; "within 6″ of your territory" uses a 1″ grid of the territory; the fugitive is the enemy HERO with the most points; Daring Rescue counts an enemy unit in combat at the start of the turn destroyed by a melee attack from a unit that charged this turn. With cards named, the replay's AoS scoring passes the completed count instead of leaving battle tactics unresolved; without cards, or with `tactics:false`, it is as before. Tests: `tests/js/round_aos_tactics.test.js`.

### AoS manifestations in the five-round replay (2026-12-19)
With "Cast spells, chant prayers and summon manifestations…" ticked (cfg.spells; cfg.manifestations:false leaves them out), the replay plays manifestations (`web/aos_manifest.js`, WHManifest).
- **Rules read** (Wahapedia aos4 "Magic 2026-27", 7.0 and 7.2; FAQ under 3.0): manifestations are not units; endless spells are summoned by WIZARDS and invocations by PRIESTS with the SUMMON spell or prayer of their lore; a Move of "-" means they cannot move, otherwise they move as units do; Banish Manifestation is used instead of a spell or prayer on a manifestation within 30″ not summoned this turn, 2D6 plus 1 for each enemy manifestation after the first, removed on the banishment value or more, each manifestation once per turn. Control scores belong to units, and the FAQ treats a manifestation's Control as 0, so manifestations never count towards objective control. Rule 7.1 (Severed Connection, read 2026-12-20 from the in-page text): a manifestation is removed when the unit that summoned it is destroyed. The replay applies it.
- **Data**: the SUMMON spell's text gives the manifestation, its set-up range and the "more than 9″ from all enemy units" clause; the warscroll comes from the army's units or the universal manifestations. The page now loads the export's "Endless Spells" file once and adds its manifestation lores to every AoS army (rows marked `universal`, so a list can name "Manifestation Lore - Morbid Conjuration") and its warscrolls as `rules.manifestations` (never as units). On manifestation warscrolls the export's Control column is the banishment value.
- **Effects applied**: hit, wound and save modifiers and control-score changes on friendly or enemy units within a range (passed to the attack kernel like spell effects; control changes never take a unit below 0, the replay's reading), and hero-phase mortal damage on each enemy unit within a range ("Roll a D3 for each enemy unit within 6″…", "pick each enemy unit within 6″… On a 4+, inflict D3 mortal damage"), in the owner's hero phase (the data has no Your/Enemy timing), with "was summoned this phase" / "was not set up this turn" kept. Weapons, parts and every other ability are listed as not played.
- **Policies** (in each run's checks): a WIZARD or PRIEST banishes first when an enemy manifestation is in range (lowest banishment value first), then summons a readable manifestation that is not on the battlefield (and was not removed this turn) before its other spells; set-up is one part on a 1″ grid, wholly within the range (centre 1″ inside), visible to the caster, at least 3″ (or the stated distance) from enemy units and 1″ from every unit, as close as it can to the enemy units, the marker or the friendly units its effects need; a manifestation with a Move goes up to it toward the same, never ending in combat range of an enemy unit; units never attack it.
- **Manifestations that fight** (added the same day): one with weapons, a Health characteristic and a readable Move ("-" counts as 0) joins the replay as a group when summoned. It charges, shoots and fights with its weapons through the same attack kernel, can be shot, fought, hit by spells and destroyed (then removed from play; it does not count as a destroyed unit for scoring), has Control 0, is never picked for commands or friendly spells, and friendly army effects (formation, spells, auras) do not change its attacks (7.0: manifestations are not affected by friendly abilities unless stated). Units can move through one with no Move; one with a Move has a combat range like a unit. It does not move in the turn it is set up (24.0) but may charge. Its other abilities are listed as not played. This raises the summon spells the replay can play from 12 to 51 of 74 on the 2026-11-22 export.
- **More manifestation abilities** (M8, 2026-12-20): a passive modifier "for friendly and enemy units while they are within N″ of this unit" to save or ward rolls is two auras, one for each army (a manifestation is still not affected by its own army's); an end-of-turn "Pick an enemy unit in combat with this unit … Inflict X mortal damage" is played for a manifestation that fights, on the first enemy unit in combat with it by id order (policy), with ward rolls. On the 2026-11-22 export that is 2 of 74 manifestation warscrolls with a save or ward aura and 1 with end-of-turn damage; other abilities are still listed as not played.
- **Several parts** (M9, 2026-12-20): the SUMMON spell's part count and spacing are read ("has N parts that must each be set up within D″ of at least 1 other part", "… within D″ of each other", "the second and third parts exactly D″ from the first part and from each other", "touching each other": 13 summon spells on the 2026-11-22 export). Each part is set up on the 1″ grid by the same rules as the first, at least 1″ from the other parts and within the stated spacing (policies: "exactly" means within half an inch of it on the grid; "touching" is read as within 2″; for "the first part … within 18″ of the caster" only the first part is held to the caster's range). Ranges for auras, damage, healing, charge modifiers and Banish Manifestation are measured to the closest part. The parts move together by the same vector, and the move is shortened when a part would end off the board, in solid terrain or within an enemy unit's combat range. A manifestation whose parts are each armed ("Each part of this MANIFESTATION is armed with …", 4 warscrolls) attacks with the Attacks of every part summed, from its first part's position, which is also where it can be attacked; its Health is shared, as the Multiple Parts rule says. The map draws every part as a diamond with a dashed line between them. A layout the reader does not know plays one part and says so.
- **Tactics** (M12): the attack calculator offers the hit, wound, save and ward auras of each manifestation an army can summon (from its lores), on the attacker or the unit attacked by the same side and keyword rules as the replay, weighted like spells by the chance the SUMMON spell goes off (with one unbind attempt when the other army has a WIZARD). The odds table adds a Banish Manifestation table (banishment 5+ to 10+, with 1 to 3 enemy manifestations), and Rule checks takes "Banish Manifestation (2D6)" with the banishment value and the number of enemy manifestations.
- **Part moves, teleports, set-up bans** (N2, 2026-12-20): "Pick a part … set it up again wholly within N″ of the other part" (Foot of Gork, Shards of Valagharr shapes): in its army's movement phase (not the turn it was summoned) the part farther from the enemy goes to the grid spot within N″ of the other part closest to an enemy unit (more than the stated distance from enemy units, otherwise 1″ clear of every unit); "Then, roll a D3 for each enemy unit within 3″ … On a 2+ mortal damage equal to the roll" is rolled with wards, and a keyword that "subtracts 1 from the number of dice rolled when making charge rolls" makes that unit charge with one dice until the start of the manifestation owner's next turn (Forward to Victory re-rolls one dice too). "Pick a friendly unit wholly within N″ of one part … set it up again wholly within M″ of the other part and more than D″ from all enemy units" (Soulscream Bridge shape): before the movement phase's moves, the unit (not in combat, not ran) whose route to a marker its army does not hold gets shorter by more than its Move is set up there (policy: wholly within read as the centre 1″ inside), and it makes no normal move that phase (policy). "Enemy units cannot be set up within N″ of either part": the other army's reserves and teleports keep out. "For each part, pick an enemy unit within 3″ of that part … D3 … 2+ mortal damage equal to the roll" (Soulsnare Shackles shape): one unit per part, each once, in the owner's hero phase; the Move reduction is not modelled. The bridge is set up with its first part by its own army and the other toward a marker. FLY loss near Shards and Umbral Spellportal's casting changes are listed as not played. Summon spells the replay plays: 51 → 56 of 74 on the 2026-11-22 export.
- **Severed Connection** (rule 7.1, read 2026-12-20 from the Wahapedia core rules page text in the browser): "If the unit that summoned a manifestation is destroyed, that manifestation is removed from the battlefield." Applied by default; `cfg.severed:false` is the what-if where they stay, offered as "Manifestations go vs stay when their caster dies" under Decision to test.
- **Power levels** (Magic 1.1 and 4.0, read 2026-12-20): a WIZARD or PRIEST uses as many spells or prayers per phase as its power level, and a WIZARD uses Unbind as many times per phase as its power level. The replay reads the level from unit `params` (else a "WIZARD (2)" keyword, else 1, and the checks say when the bundle has none); a banish uses one of the caster's uses; Magical Intervention stays one attempt. Power-level spells and prayers (N10, 2026-12-20): "Add/Subtract N to/from the target's (or this unit's) power level" and "... the power level of each target" are read (clause kind `power`); in the replay they go on a WIZARD or PRIEST (an enemy one with power left, or a friendly one), change spell, prayer and unbind counts while they last, never below 0, and a caster that raises its own level gets the extra use that phase. Conditional power-level abilities (while contesting, when a unit is destroyed) are not applied.
- **Ward-roll modifiers** (M10): "Add/Subtract N to/from ward rolls for …" is read as a defence effect for spells, prayers, auras and the attack calculator. A modifier changes the ward needed (a 5+ ward at −1 needs a 6; past 6 there is no ward); the exact kernel and the replay's mortal-damage ward rolls both use it. Scoped modifiers ("for attacks that …") are not applied to mortal damage.
- **Viewer**: diamonds marked M on the map (a manifestation that fights is drawn as a group token instead), "Manifestations on the battlefield" in the step summary, control changes on the followed group, and the marker inspector says when a manifestation changed a group's control score.
- Coverage on the 2026-11-22 export: 73 of 74 SUMMON spells name a warscroll in the data; 12 of those have an effect the replay applies (for example Rune of Petrification, Warp Lightning Vortex, Everblaze Comet, Morkspit Marsh, Soulstealer Carrion, Bell of Doom, Celestian Vortex).
- Tests: `tests/js/round_aos_manifest.test.js` and `tests/js/round_aos_manifest_more.test.js` (synthetic manifestations).

### AoS modifier spells and prayers in the five-round replay (2026-12-19)
The spell option now also casts modifier spells and chants prayers ("Cast spells and chant prayers from the warscrolls and the lores named in each list").
- **Modifiers**: hit, wound, save, Rend, Attacks, Damage, ward, re-roll and Crit clauses the effect reader parses, on the spell's target or the caster, lasting "for the rest of the turn" or "until the start of your next turn". They are stored on the unit and passed to every attack they change (`battle_exchange` hands them to the AoS attack kernel as the attacker's attack effects and the target's defence effects; Companion weapons ignore friendly hit modifiers as in the calculator). Conditional clauses, clauses with their own range and other effects are not applied and the event says so.
- **Prayers**: each PRIEST chants one prayer per hero phase on D6 (rules as summarised in `aos_magic.js`): an unmodified 1 fails and loses D3 ritual points; otherwise roll plus banked points at or above the chanting value answers it and the points reset, else the roll is banked. Prayers are not unbound.
- **Choice** (stated policy): damage first when a damage spell has a target; otherwise the modifier on the highest-points eligible unit that could fight this turn (an enemy within a move plus a 12″ charge, or in its shooting range).
- Coverage on the 2026-11-22 export: 33 of 99 lore spells (14 damage, 19 modifiers) and 18 of 66 prayers.
- Tests: `tests/js/round_aos_spells.test.js` (synthetic lores), including a kernel check that +1 save lowers the damage of the same roll.

### AoS spells and the marker inspector in the five-round replay (2026-12-19)
- **Spells** (opt-in under Terrain and rules: "Cast mortal-damage spells from the warscrolls and the lores named in each list"). In the active army's hero phase each WIZARD attempts one spell the army knows (`WHMagic.known`: warscrolls plus lores named in the list) that has a casting value in the data, targets a visible enemy unit within range (or "the closest visible enemy unit", at any range) and inflicts mortal damage the effect reader can roll. The spell with the best cast chance times expected damage is chosen. Rules as summarised in `aos_magic.js`: 2D6 at or above the casting value; two unmodified 1s miscast (fails, D3 mortal damage to the caster); one enemy WIZARD within 30″ may unbind by beating the casting roll. Ward rolls per point of damage; kills count for scoring. Replay policies, stated in every run's checks: one attempt per WIZARD (power levels are not in the rules data), each spell once per army per turn, each enemy WIZARD unbinds at most once per hero phase, the spell's other effects not applied, no prayers or manifestations, no Magical Intervention. On the 2026-11-22 export 14 of 99 lore spells qualify (most lore spells are buffs, debuffs or movement; warscroll spells have no casting value in the compiled data). On the 2026-12-20 export warscroll spells and prayers carry their values too (113 of them on WIZARD and PRIEST warscrolls); 24 of those have an effect the replay applies and are played (measured by building each faction's casters into a replay and reading its checks).
- **Marker inspector** ("Which models are in control range?", `web/round_control.js`) now works for AoS too: uncheck models outside 3″ and see the holder and the battleplan VP change. A tie leaves the marker with its previous holder, as in the replay.
- Tests: `tests/js/round_aos_spells.test.js`, `tests/js/round_control.test.js`.

## AoS enhancements and the wider effect reader (2026-12-17)

- **Enhancements from the list** (`web/listparse.js`, `WHMagic.enhancementsOf`). Under an AoS unit, a line "Heroic Trait: X", "Artefact: X", "Artefact of Power: X", "Monstrous Trait: X" or "Enhancement: X", or a bare line that is exactly the name of one of the faction's heroic traits, artefacts or monstrous traits (an Army of Renown's own included), becomes that unit's enhancement (`enhs`). Before this, AoS enhancements were treated as wargear text and never reached Pip or the maths.
- **What they do.** Each enhancement is read with the spell and trait sentence reader. Effects on "this unit" are offered in the attack calculator only for the unit that carries it (the box is now "Spells, prayers, auras, battle traits and enhancements"; nothing is ticked by default). Rules in play and Pip's RULES IN PLAY block list each enhancement with its unit, the effects the page applies and what is not modelled by kind (for example "1 movement"). Pip's army rules brief gets each enhancement's full text; a name not found in the faction rules is flagged, not guessed.
- **New sentence shapes.** Subtract N from the Rend of [melee|ranged] weapons used for attacks that target a unit, or of the target's weapons; "Roll a D3/D6" followed by "On a N+, inflict mortal damage equal to the roll" (averaged over the right die); ±N to control scores or charge rolls (listed for Pip, not in the calculator); Heal (N) each target. Sentences the page still can't apply are counted by kind: set-up, movement, resources, objectives, healing, commands, attacks, other.
- **Rend reduction in the dice maths** (`web/calc.js`). A target's `rendMinusMelee`/`rendMinusRanged` lowers the attacker's Rend (never below 0). Warscroll passives of the shapes "Subtract N from the Rend characteristic of [melee|ranged] weapons used for attacks that target this unit." and "… of melee weapons used by enemy units while they are in combat with this unit." are now applied automatically and named under the result.
- **Coverage on the 2026-11-22 export** (heroic traits, artefacts and battle formations with at least one sentence the page reads, before → after): battle formations 22 → 28 of 151, artefacts 27 → 32 of 138, heroic traits 14 → 20 of 138, monstrous traits 5 → 8 of 24, Army of Renown traits 46 → 58 of 403. Most of the rest are movement, set-up and faction resource rules, which the page lists by kind instead of applying.
- **More sentence shapes (2026-12-18)** (`WHMagic.readEffect`): "for the rest of the battle round" as a duration, keywords ending in "!", "While …:" / "If …:" conditions written with a colon, "Roll a D3 for each target", "pick an enemy unit in combat with the target and roll a D3" (the damage goes to that enemy unit), and "On a 2+:" with a colon. Coverage counted over every table, Armies of Renown included (at least one sentence read, before → after): battle formations 28 → 33 of 151, artefacts 57 → 62 of 221, heroic traits 33 → 40 of 221, monstrous traits 8 of 24 (unchanged). Prompt version pip-tactical-14. Tests: `tests/js/aos_enhancements.test.js`.
- **More sentence shapes (2026-12-22)** (`WHMagic.readEffect`), from a survey of every sentence the page could not read in the 2026-12-22 bundle's battle formations, artefacts, heroic traits and monstrous traits. Now applied in the attack calculator: "CRIT (2 HITS)" written in capitals, a ward against shooting or combat attacks only ("WARD (3+) against damage inflicted by shooting attacks"), "+1 to the Attacks characteristic of friendly X units" (all their weapons), "+N to the Attacks characteristic of its melee weapons" after a condition on this unit, "that charged in the same turn" and "while they have …" kept as conditions, and "while … within 12\" of this unit and under orders" read as a range plus a condition. Now read and listed for Pip and Rules in play, not applied: not destroyed on a roll, fight twice, mortal damage back on an unmodified save, a PRIEST or WIZARD level granted, casting/chanting/unbinding roll modifiers, slain models returned, and "can move up to N\"". Coverage (at least one sentence read, rows counted once per faction file, before → after): battle formations 31 → 42 of 151, artefacts 66 → 72 of 224, heroic traits 43 → 59 of 224, monstrous traits 8 of 24. The rest are mostly movement, set-up and faction resources (fury, rage dice, fate points). Tests: `tests/js/aos_magic.test.js`.
- **Effects on a roll and Battle Damaged (2026-12-22, second pass)** (`WHMagic.readEffect`), measured over every AoS ability text with an Effect in the 2026-12-22 bundle (4,075 texts): texts with at least one read clause went from 1,031 to 1,123 (before Battle Damaged).
  - "Roll a dice. On a 3+, <effect>" (and "On a 2+: …", and after "Roll a D3"): the effect is read with `onRoll {need, sides, p}` and a condition such as "on a 3+ on the dice (67%)". This gives 88 clauses across spells, prayers, warscroll abilities and enhancements. A condition stops the replay and the "always on" ticks from applying it unasked. In the attack calculator a ticked one is weighted by its chance (it joins the weighted mixture), and a mortal-damage one is averaged with that chance. A condition on the roll sentence ("If this unit is in combat, roll a dice.") now stays on the effect it leads to; before, it was dropped from mortal-damage rolls. Without a stated single roll, "On a 3+, …" stays unread.
  - "… made by friendly X units that target an enemy unit that is contesting an objective you do not control": the target clause is read as a condition.
  - **Battle Damaged.** 107 of the 123 monster tables are read: "While this unit has N or more damage points, the Attacks characteristic of its X is N", with an optional Control characteristic beside it. Every named weapon matches the warscroll's weapon list. Second pass: the split "N for Calamitous Sweep and N for Crushing Blow" tables give one clause per weapon profile (the export names them "Fortcrusha Flail: Calamitous Sweep"), so 115 of 123 are read. Third pass (same day): the Cogforts' two-line table and a caster's power-level drop, so 122 of 123 are read; the replay gives a damaged caster fewer spells and unbinds. Not read: Trugg's Leystone dice, an ability the replay does not play.
    - The attack calculator offers it as an option on the attacker's own warscroll. It is never ticked by default, and it sets only that weapon's Attacks (`calc.js` `mods.attacksSet`, noted "Battle damaged: Attacks 3 (was 6)").
    - The five-round replay applies it to a single-model unit once its Health minus its remaining wounds reaches the threshold, and notes it on the attack. `cfg.battleDamaged: false` turns it off. A Control characteristic in the table replaces the unit's once it reaches the threshold (single model).
  - Test: `tests/js/aos_battle_damaged.test.js`, plus the "On a 3+" cases in `aos_magic.test.js`.
- **Precision in the 40K kernel (2026-12-22).** `WHCalc.resolve` now applies Precision exactly when the target has CHARACTER and non-CHARACTER models: the Precision weapons are resolved first (the attacker's choice of order) with the CHARACTER models at the front of the allocation order, and then, for each (models destroyed, wounds left) outcome, the other weapons are resolved against what is left in the defender's order (CHARACTER models still last). The result carries `precision.pCharacterDestroyed`. The CHARACTER is assumed visible to every firer. Checked against a 400,000-game simulation (2.0016 against 2.0000 expected damage, and the same chance the CHARACTER dies). The attack calculator uses it (and offers Epic Challenge as a buff). The five-round replay stages Precision itself since the same day (see "Finishing pass"). Two-way exchanges still pass `noPrecision` and remove models in a fixed order, bodyguard first; there Precision stays "allocation excluded". The Rules in play Precision table keeps its own single-weapon check. Epic Challenge is a `mods.precision` on one volley entry, set by `attack_calc` for the first selected CHARACTER entry's melee weapons. Test: `tests/js/precision_kernel.test.js`.
- **Tests.** `tests/js/aos_enhancements.test.js` (list parsing, per-unit application, the Rules in play line, the D3 mortal-damage average, the unread kinds and the kernel's Rend reduction against a hand-worked save) on synthetic warscrolls.

## AoS list check (2026-12-17)

`web/aos_listcheck.js` (`WHAoSList`), from the Army Composition 2026-27 section of the core rules page (read 2026-12-17). Before, the AoS list check only compared points, the number of HEROES and a rough unit count.

- **Regiments** are read from the list's "General's Regiment" / "Regiment N" / "Auxiliary Units" / "Regiments of Renown" headers (`listparse.js` sets `regiment`). In each regiment the first HERO leads; up to 3 non-HERO units (4 in the general's regiment); 1 to 5 regiments. Each unit must fit one of the leader's battle-profile options (`regiment_options` in the rules data, such as "0-1 Cavalry, Any Infantry"), matched by unit name, the faction, a unit keyword or battle-profile keyword (singular or plural), or for a HERO the role its notes say it can join as ("(Headstompa)" in the list is read as that role, not as an enhancement). Option limits are honoured with an exact assignment. In a combined army (Orruk Warclans) a HERO that exists once per sub-faction may lead with any of its versions.
- **General, reinforced, UNIQUE, enhancements.** One general, a HERO that leads its regiment, and the WARMASTER if there is one. Reinforced units: not size 1, not UNIQUE, not when the battle profile says so, at most twice the size. UNIQUE once, never with an enhancement. Enhancements: found in the faction rules, one per table, never the same one twice, never two of a type on a unit; on a non-HERO the page asks you to check the table's eligibility.
- **Auxiliary units** add +20 points for each after the first, cumulative; the total includes it and the CP rule is noted.
- **Regiments of Renown** (core rules 3.5, read 2026-12-22 in the built-in browser on Bryan's computer): one per army unless its notes say otherwise (more is an issue), a unit in one can't be the general (a WARMASTER in one doesn't have to be), and a regiment named on one line under the header must be one of this army's Regiment of Renown rows (found only in another army's file is an issue). Units listed one by one under the header are not checked, and the page says so.
- **Not checked.** The eligibility rules inside each enhancement table. Lists without regiment headers skip the regiment checks and say so. The check's problems and notes reach Pip through the evidence contract as before.
- **Tests.** `tests/js/aos_listcheck.test.js` (a legal list, option limits, a HERO without a role, too many units, WARMASTER, UNIQUE, reinforced, enhancement tables and the auxiliary surcharge). The two AoS example lists on the page pass with the real rules bundle (2026-11-22 export).

## AoS coaching parity: Mission fit and framework lines (2026-12-17)

- **Mission fit for AoS** (`WHCoaching.aosIntentCheck`). The plan cards' Coaching check had a 40K-only Mission fit line. AoS now gets one from the army's two battle tactic cards (our `missions_aos.json` summary): how many tactics need 2 or more friendly units in place (and the most any needs), how many need units to move, charge or stand somewhere, how many need enemy units damaged or destroyed, against the list's unit count, Move 10"+ units, FLY and reserve units. A list of 8 units or fewer whose cards have 2+ multi-unit tactics is flagged; the threshold is a stated heuristic, not fitted.
- **AoS framework lines for Pip.** Three lines join the shared analysis framework for AoS prompts: the priority roll and double turn (plan both outcomes each round), CP and the underdog (4 CP a round, what to keep for the opponent's turn, which commands), and battle tactics (which one each turn, which units, what it costs). Prompt version pip-tactical-12.
- **List-lab charge examples.** The 40K fixed examples (Nazdreg, Immortals) use declared unit numbers; the "Your matchup · charge and fight" mode already works for AoS lists (2D6 or 3D6, re-roll), so no fixed AoS example was added rather than commit warscroll numbers.
- **Tests.** `tests/js/aos_coaching.test.js`.

## Damage odds table (2026-12-08)

`web/odds_table.js` is a learning reference in the Tactical decision planner, for 40K (11th edition) and Age of Sigmar (4th). It needs no lists.

- **Table.** Rows are every hit roll (2+ to 6+) by wound roll (2+ to 6+); columns are the save the target actually rolls (2+ to 6+, or none): in 40K the save after AP, or the invulnerable save if that is better; in AoS the save after Rend. Each cell is the share of attacks that become unsaved wounds, from the exact kernel (`WHCalc.resolve`) with a one-attack reference weapon of Damage 1 (40K wound rolls come from a Strength and Toughness pair on the core rules chart). So unmodified 1s fail, unmodified 6s succeed (40K), modifiers are capped at ±1, and keyword abilities work as in the Attack calculator.
- **Change view.** One change at a time is applied to every cell and shown with its relative change: ±1 to hit, ±1 to wound, the save one worse or better (AP or Rend, a 2+ save can't get better, a 6+ save one worse is no save), re-roll 1s or all fails for hits and wounds, Lethal Hits, Sustained Hits 1, Devastating Wounds and Feel No Pain 6+/5+ (40K); Crit (2 Hits), Crit (Auto-wound), Crit (Mortal) and wards 6+/5+ (AoS). Tapping a cell shows its three chances as fractions and every change ranked by size. A cell where the chosen change does nothing is marked and explained under the table rather than shown as ±0: "max" (a 2+ hit, wound or save can't get better, an unmodified 1 always fails), "min" (a 6+ hit or wound can't get worse, an unmodified 6 always succeeds) and "no save" (better AP or Rend, or Devastating Wounds, against no save). A test checks that every zero-change cell in every view has one of these reasons. Since 2026-12-08 the changes are tick boxes and can be stacked, combined as the core rules combine them: hit and wound modifiers are added up and capped at ±1 (a +1 and a −1 cancel, tagged "cancel"), save steps add up (AP one better and a save one better cancel), the save stays between 2+ and none, re-rolls of the same roll and Feel No Pain or wards don't stack (the better one is used, "overlap"), and a weapon has one AoS Crit ability (ticking one unticks the others). A cell where the gains and losses of the stack exactly balance is tagged "±0". The cell breakdown gives the stack's result and names any ticked change that adds nothing to that cell, with the reason. Tests check stacks against hand-worked values and that every zero-change cell under any pair of changes, in both games, has a reason.
- **Rules of thumb.** Generated from the same kernel: the gain from one step better on a roll needed (6+ to 5+ doubles, 3+ to 2+ adds a quarter), from re-rolling 1s (always a sixth) or all fails, and from the target's save one worse.
- **Your numbers.** Attacks per model, models attacking, hit, Strength and Toughness (or AoS hit and wound), AP or Rend, Damage (dice allowed), the target's save, invulnerable save, Feel No Pain or ward, models and wounds, plus hit and wound modifiers, re-rolls, Sustained/Lethal/Devastating (or AoS Crit abilities). Shows the rolls needed, the highlighted table cell (before modifiers), expected hits, wounds, unsaved wounds, damage, models destroyed and the chance to destroy the unit, from one activation with damage spread model by model. It can be filled from a weapon and a target in the matched lists; what the short form leaves out (Anti, Blast, Melta, Rapid Fire, Heavy, Lance, conditional keywords, mixed-model targets, the target's own hit/wound/AP modifiers or damage reduction, AoS Anti and Charge) is listed, and the Attack calculator models those.
- **Tests.** `tests/js/odds_table.test.js` checks every cell, each change and the rules of thumb against hand-worked dice maths, and "your numbers" against the kernel and the Attack calculator; `tests/js/odds_table_ui.test.js` drives the panel with jsdom at 400px and 1280px in both games. A Playwright check of the panel's styles found no page overflow at 400px.

## Tactics tab (2026-12-08)

The Tactical decision planner, with the attack calculator and the damage odds table inside it, moved from the Matchup page to its own **Tactics** tab (`#tactics`, `section#v-tactics`). Element ids are unchanged, and it still uses the lists matched on the Matchup tab; a line at the top says which lists (or asks to match them; the odds table works without). The Matchup page keeps a one-line pointer. `tests/js/odds_table_ui.test.js` checks the tab's contents, the nav link and the route; a Playwright check with real 40K rules data found the tab opens from the link and the URL, with no page overflow at 400px or 1280px.

## Unit share in real lists, and top lists outside Germany (2026-12-08)

**Badges.** Every matched unit on the Matchup tab and in the Reminders tab now shows how often real lists take it:
- "In N% of M tournament lists": share of the army's Tabletop Herald lists (Germany, `web/unitfreq_40k.json`) that
  include the unit at least once. Hidden in rules-only benchmark mode and for allied units. Fewer than 20 lists is
  flagged as a small sample in the tooltip.
- "n of m top lists worldwide": how many of the army's top-placing lists from major events outside Germany include
  the unit (`web/unitfreq_world_40k.json`). Kept as a separate count, not mixed into the German share, because these
  are top finishers only.

**Worldwide source: GrimSlate archive** (`tools/grimslate_collect.js`). 111 lists from 11 events between 8 Aug and
6 Dec 2026: World Championships Barcelona (1,002 players), WTC Warmaster GT Mechelen, Manchester and Bedfordshire
Super-Majors, Kempton Park GT, Warhammer Open Atlanta, Ottawa Champs, Utah Cup, Iowaaagh!, Fantasia Fanatic L and
SAW Must Go On II. Canes Belli War (Germany) was left out because Herald already has it. 27 armies; most have 1 to 4
lists, so read the count, not a percentage. Only unit names, army, placing and record were read; nothing about
players is kept. GrimSlate credits Best Coast Pairings and Listhammer as the origin of these lists.

**Sources checked and not used (2026-12-08):**
- Listhammer: robots.txt now disallows `ClaudeBot`, `anthropic-ai` and `Claude-Web` site-wide and sets
  `Content-Signal: ai-train=no, use=reference`; `/list/`, `/events/` and `/players/` are disallowed for everyone. The
  `/factions` win rates behind the worldwide forecast (`meta_world_*.json`) were collected before this was checked;
  ask Listhammer before the next refresh.
- war-front.win (Listhammer mirror), Stat Check and Warhammer Community: disallow Claude.
- Best Coast Pairings: terms forbid automated access (unchanged).
- Tabletop Herald outside Germany: only a few events (Austria, Switzerland, France); lists need a signed-in account.

## Matchup scenarios (2026-12-10)

The Tactics tab's **Scenario** sub-tab (`#tp-scenario-wrap`, `web/scenario.js`, `WHScenario`) answers "20 Boyz charge the C'tan Shard of the Nightbringer: what happens?" without any list. Pick an army, a unit and a model count for each side (the datasheet sizes are shown: 40K from the points rows; AoS the unit size and, unless HERO, MONSTER or UNIQUE, twice it; any other count is allowed and flagged, for a unit that has already lost models), the attack (charge then fight, fight, or shoot) and the reply (fights back, shoots back, none).

- **Step 1** is one activation from the attack calculators' kernels (`WHAttackCalc.compute` for 40K, `WHAoS.attack.compute` for AoS), with the default weapon selection (40K: each model's best melee weapon, the best variant of a gun; AoS: every weapon). The charge sets the calculators' "charged" buff (40K Lance; AoS Charge +1 Damage) and, in AoS, the defender's "target charged" (Anti-charge +1 Rend). No other buffs: army, detachment, formation, command, spell and aura effects belong in the Attack calculator.
- **Step 2** is exact over step 1's casualties: for each number of models step 1 can destroy, the survivors' reply against the full-strength first unit is computed and weighted by that number's chance. Shown: chance any survive to reply, expected damage and models, chance to destroy, all counting every game.
- **Buffs (2026-12-22).** Each side has a closed "buffs" box with the attack calculator's buff list for that game (+1 to hit, re-rolls, Lethal Hits, +1 Rend and so on), without the charge flags, which the scenario sets itself from the attack chosen. Ticked buffs go into that side's strikes (its first strike or its reply); the explanation under the result names them. Debuffs on the target are not offered here (use the Attack calculator).
- **Order.** When both sides fight, the user can make the target strike first. Abilities that read as Fights First (40K) or STRIKE-FIRST for the unit itself (AoS) are named with a warning; the page does not decide whether they apply.
- **Damaged profiles (40K, 2026-12-22).** When the reply comes from a single model whose damaged profile reads "While this model has X-Y wounds remaining, ... each time this model makes an attack, subtract 1 from the Hit roll" (250 of 254 damaged profiles in the 2026-12-20 export), its reply is split by the wounds the first strike left it: the healthy reply weighted by the chance of more than Y wounds left, the reply at −1 to hit (the calculator's "−1 to be hit" on its target, so the ±1 cap still holds) by the chance of X-Y left. The result says so and gives that chance. Other damaged shapes and multi-model units are named, not applied.
- **Casualty order (40K, 2026-12-22).** "Survivors' weapons" sets which weapons the replying survivors keep. The default is the datasheet loadout for that many models (as before). "Keep the special weapons" starts from the full unit's loadout and removes the most common limited weapons first; "Lose the special weapons first" removes the rarest first. A weapon every model carries stays with every survivor. Counts only: the page has no per-model loadout, so each casualty is assumed to carry one limited weapon (stated in the result). AoS ignores it. Tests: `tests/js/scenario_casualties.test.js`.
- **Stated assumptions.** Wounds on a damaged survivor do not lower its attacks except as above; other 40K damaged profiles are named and not applied. Survivors keep the unit's special weapons while the model count allows (casualties from the rank and file first), using the page's loadout reader. The charge is assumed to succeed (Rule checks has the odds). Each step lists the target profile the kernel used and the abilities it did not include.
- Tests: `tests/js/scenario.test.js` (hand-worked 40K and AoS values from the synthetic rosters, mixtures over survivors, order, no-weapon replies) and `tests/js/scenario_ui.test.js` (jsdom, both games, 400px and 1280px). A Playwright check with the real rules bundle: 20 Boyz charging the C'tan Shard of the Nightbringer gives 2.3 expected damage of 16 (Necrodermis, Feel No Pain 5+ and the 4+ invulnerable save counted) and the sweep reply 7.8 Boyz; no script errors and no page overflow at 400px or 1280px.

**AoS Scoring: decision prompt.** After "Compare scoring", "Copy decision prompt for Pip" copies the same kind of conditional decision-point prompt as the 40K planner (`WHAoS.tactics.decisionPrompt`): battleplan, perspective, roster, both options with their VP and the free-text context and actions (read when copying). Changing a number makes the comparison stale until compared again. Tested in `tests/js/aos_ui.test.js`.

## Tactics sub-tabs, shared buffs, saved units and drill (2026-12-09)

- **Sub-tabs.** The Tactics tab has five sub-tabs (six since 2026-12-10, with Scenario after Attack calc): Attack calc (`#tp-attack-wrap`), Odds table (`#tp-odds-wrap`), Drill (`#tp-drill-wrap`), Scoring (`#tp-scoring-wrap`: the 40K deployment branches and scoring compare, or the AoS ones) and Rule checks (`#tp-checks-wrap`: 40K Heroic Intervention / Precision / reserves checks and Punishment; AoS charge odds). One panel shows at a time; the choice is kept in localStorage (`tp-sub`). Element ids of the tools are unchanged.
- **Shared buffs.** `web/shared_buffs.js` (`WHSharedBuffs`) keeps, per game, the odds table's stack of steps and the calculator's own settings. A calculator buff or debuff that equals a table step (+1/−1 to hit or wound, AP/Rend one better or worse, re-rolls, Lethal, Sustained 1, Devastating, Feel No Pain 6+/5+; AoS Crit abilities and wards 6+/5+) is read from and written to the stack, so ticking it in either place ticks it in the other. Where the table holds two overlapping steps (re-roll 1s and re-roll all, Feel No Pain 6+ and 5+), the calculator uses the better one, as the core rules do. A calculator value with no table step (Sustained Hits 2, Feel No Pain 4+, +1 Strength, Lance and so on) stays the calculator's own and is listed under the table. Kept for the visit only. `tests/js/shared_buffs.test.js` checks that every table step maps to a real calculator field and option, both directions, and that both give the same change.
- **Saved units.** `web/saved_units.js` (`WHSaved`) stores, per game, in this browser's localStorage only (`wh-saved-v1`, at most 40 of each kind): pinned matchups from the attack calculator (unit names, shooting or melee, weapon counts; a pin applies when both units are in the loaded lists, on either side, and says so when not), and saved attacks and targets from the odds table's "Your numbers" (attack half or target half of the form). Nothing is sent anywhere. Tested in `tests/js/saved_units.test.js`.
- **Drill.** `web/drill.js` (`WHDrill`) asks what share of attacks become unsaved wounds (Damage 1) for a random attack, with four choices. Levels: 1 rolls given; 2 read the profile (40K BS, S against T, AP against the save, invulnerable saves; AoS Rend and wards); 3 adds one rule from the odds table's steps. The right answer is `WHOddsTable.perAttack`, so it matches the table and the calculator; wrong choices are named slips (a roll one step off, AP/Rend or the invulnerable save left out, the extra rule left out) or multiples of the answer, all distinct as shown. Score, streak and time are for the visit; the best streak is kept in localStorage. AoS level 4 ("Magic and movement", 2026-12-20, N6) asks instead for the chance of one roll the game turns on: a spell going off (casting value, ±1, with or without an enemy unbinder within 30″), a prayer answered this turn with banked ritual points, a manifestation banished (+1 per extra enemy manifestation), a charge reaching (the gap less ½″ on 2D6, +1, or one dice), or a run reaching (D6 added to the Move, with At the Double noted). Answers are `WHMagic.castOdds/chantOdds/banishOdds` or exact dice sums; slips are the unbind, modifier, banked points or extra manifestations left out, the full gap counted, or two dice for one; `tests/js/drill_aos_rolls.test.js` checks 400 against brute-force dice. `tests/js/drill.test.js` checks 900 seeded questions; `tests/js/tactics_tabs_ui.test.js` drives the sub-tabs, sharing, pins, saved units and the drill with jsdom at 400px and 1280px in both games. A Playwright check with the real rules bundle (both example matchups) found no script errors and no page overflow at 400px or 1280px.

## Ranked move suggestions (2026-12-09)

Bryan approved item 1 of the next-steps list: Pip lists the moves each side is likeliest to make at each key decision, ranked, with a reason for each.

- **Page candidates** (`web/move_candidates.js`, `move-candidates.v1`, panel "Move candidates" on the matchup page). Built only from facts the page already computes. Windows: Deployment, Reserves, Round 1, Round 2, Round 3, Rounds 4-5; up to five options per side and window. Option kinds: deploy back / screen / push forward with Scouts and Infiltrators / contest objectives; keep everything on the table / Deep Strike a unit / strategic reserves; round-1 strike; trade (a kill of 25%+ of a unit's wounds in one activation, the Army breakdown threshold); Precision snipe; reserve arrival; work a secondary the list fits; protect the lead, all-in on primary, deny holders, preserve the main damage piece.
- **AoS spells and prayers as move candidates** (2026-12-22). In rounds 1 and 2 an AoS side gets up to two hero-phase options from the Rules in play magic facts (`aos_magic.js`): "Cast X at <target>" for mortal-damage spells (chance to go off against the enemy's unbind when it has a WIZARD, times the share of the best target's wounds the expected mortal damage removes, weight 5), "Cast/Chant X before the key fight" for spells and prayers whose modifier the attack calculator reads (chance x 2), and "Summon X" in round 1 only (chance x 2; a manifestation stays once summoned). A prayer's chance is chanting this turn with no banked ritual points. Spells with no caster in the list, or whose effect the page cannot read, are left out; a spell listed twice in the facts is one option. Range has been checked since 2026-12-22 (see "Finishing pass"); visibility is not, and the reason says so.
- **Page order** is a points heuristic with every weight stated in `WHMoves.WEIGHTS` and every factor shown under "Why this place": 1.5 per enemy kill piece that reaches your zone in round 1 (move plus range, or move plus a 50% charge, against the shortest distance between the two deployment zones; capped at 6), 2 for going second, 2 per Scouts/Infiltrators unit, 1 per opening-tempo VP (upper bound), 2 per objective in range on arrival from reserves, 5 x kill share, 6 x the target's share of its army's damage, 4 x charge chance, 6 x Precision kill chance, 1.5 per secondary piece, 0.25 per point of OC/Control (capped at 5), 0.1 per effective wound on the holders. It is not fitted to games and is not a prediction.
- **Pip's ranking.** The analysis prompt has a MOVE CANDIDATES block and a new "Ranked moves" section: for each side, Deployment, Reserves and rounds 1-5, 2-4 options from likeliest to least likely, a chance for each ([Judgement], at most 100% per decision), a one-line reason, ★ on the move Pip recommends (not necessarily the likeliest), and the page id when it matches. The plan JSON carries `ranked_moves`; the page shows it as "Likeliest moves, round by round" and saves it with a locked forecast. Evidence prompt version is now `pip-tactical-3`.
- **Checks** (`WHMoves.check`, shown under the ranking): chances outside 0-100% or adding to more than 100%, options out of order, more than one pick, unit references that are not in the list or are the other army's without being a target, unknown page ids, Deep Strike or reserves in round 1 in 40K without a named exception, and rounds with no ranking. Flags only; Pip's numbers are not changed.
- **How to measure it.** `WHMoves.coverage(grades)` reads grader files whose `moves[].match` is `rank1`..`rank4`, `listed` or `no` (legacy `first` counts as rank 1) and optional `p` (Pip's chance for the real choice) and `p1` (chance of Pip's top option); it returns top-1/2/3 coverage, mean chance of the real choice and the Brier score of the top pick. The 2026-12-07/08 graded games gave a first-option match of about 4 in 10; those games are development material, so any comparison on them is exploratory. A claim needs a fresh, preregistered set.
- **Scope.** No board state after deployment (positions, losses, score), terrain, transports, stratagems or AoS spells and prayers. Rounds 3-5 are conditional on a situation Pip states.

## December 2026 balance update (read 2026-12-09)

Read from the Warhammer Community preview articles (core rules, Imperium, Chaos, Xenos; 7 to 9 December 2026). The official rules site (40k-rules.warhammer-community.com) was not reachable from the build machine, so exact wording was not checked.
- **Dice maths** (`web/calc.js`): Ignores Cover no longer removes Stealth's benefit of cover; it still removes terrain and Indirect Fire cover. Tested in `tests/js/calc_modifiers.test.js`.
- **Core rules summary for Pip** (`web/ground.js`): Stealth vs Ignores Cover; Stealth-granting auras only work against shooters more than 12" away; MONSTER and VEHICLE models move through friendly MONSTER and VEHICLE models in Normal and Advance moves; INFANTRY, BEASTS, SWARM and MOBILE move horizontally through dense terrain; Super-heavy Walker moves through enemy MONSTER and VEHICLE models but not TITANIC ones; Emergency Disembark within 3" of the transport where possible. Tested in `tests/js/balance_update.test.js`.
- **Worldwide forecast**: names its data window (`period` in `meta_world_*.json`) and, when the data was collected before a balance update listed in `BALANCE_UPDATES` (`web/ground.js`), says it does not reflect it.
- **Not in the page's data until a newer rules export is compiled**: all faction changes (points, army rules such as Necron Reanimation Protocols moving to the Command phase, detachments, stratagems, datasheets), the new Strategic Commander CP ability and changed CP/stratagem discounts, and the mission changes (Determined Acquisition scoring, map layout pool, Force Disposition pairings). Pip is told these are missing and to flag them. Stealth auras are not read by the calculator at all, so the new 12" condition changes nothing there.

### Reported changes from a dataslate review (read 2026-12-10)
`web/balance_notes.js` (`WHBalanceNotes`) is our own summary of what a December 2026 dataslate and points review video (Art of War 40k, YouTube, machine transcript) reports changed: core and mission items (Strategic Commander, Tactical Leader, ignoring BS modifiers still beats Stealth cover, fire-and-fade no longer allows embarking, the redone map pool) and, per faction, rules changes and the direction of points changes. Points values are left out on purpose, and nothing here enters the dice maths.
- Pip gets the notes for the two factions in a matchup (analysis, game plans) or the one being scouted, labelled REPORTED CHANGES and tagged [Unverified]; it is told never to state a points value from memory and to say when a datasheet may be out of date. The core rules summary points to this block.
- The Matchup tab's "Faction evidence" card shows the same notes in a closed "December update: reported changes" panel.
- Space Marine chapters inherit the general Space Marine notes; codex chapters map to Space Marines. Tested in `tests/js/coaching.test.js` and `tests/js/coaching_ui.test.js`.
- Replace these notes once a newer Wahapedia export is compiled; the transcript itself is private and not committed.

## How Pip coaches: intent, archetype, tempo, micro, preparation (2026-12-10)
`web/coaching.js` (`WHCoaching`) adds five general coaching principles, paraphrased from a top competitive player's coaching video and never attributed on the page: intentful lists (every unit has a job; ratios serve one plan; action-heavy Force Dispositions need units to do actions), macro plan and archetype (proactive, reactive or mixed, and how archetypes meet), tempo (who holds it, the round a side commits, and a drastic course correction when losing instead of five turns of the same plan), micro (screens, charge angles, pile-in and consolidate direction, pre-measuring) and preparation and composure (what a first-time opponent gets wrong; the calm line for the side under pressure). They are tagged [Judgement] and not tested on games.
- **Prompts** (evidence prompt version `pip-tactical-4`): the principles join the evaluation method; "Who controls the pace" now asks for each army's archetype, tempo, the round-2 signs of losing it and the course correction, plus the calm line for the side under pressure; "Army identities" asks what a first-time opponent gets wrong; battle-card checklists include at least two micro checks; the game-plan JSON gains `identity.archetype`, `identity.tempo` and `if_behind`.
- **Plan cards**: archetype and tempo sit with "How this list functions", "If it's going wrong" with the matchup plan, then a "Coaching check": archetype missing or not one of the three, no course correction, list units Pip gave no standing job, and an archetype that the list profile contradicts (proactive with 60%+ of damage from shooting and no Move 10"+, Scouts, Infiltrators, Deep Strike or reserves; reactive with 60%+ from melee).
- **Mission fit** (page fact): for the side's Force Disposition, how many of its five possible primaries use actions in our `missions_40k.json` summary (Priority Assets 4, Disruption 2, Reconnaissance 2, the others 0), against the list's unit count and action-doers. A list of 10 units or fewer on a disposition with 2+ action primaries is flagged; the threshold is a stated heuristic.
- "How Pip evaluates a matchup" lists the five principles after the reference-game method.

## Compare to winning lists (2026-12-12)

The Matchup tab's **Compare to winning lists** panel (40K and, since 2026-12-17, AoS; `web/winmix.js`) compares each pasted list's role mix with the real winning tournament lists in `meta_<game>.json`.

- **Roles.** Each unit's best role comes from Unit review's scorer (`urReview(side, {ref: true})`). It is scored against the reference units, never the opponent, so a list gets the same tags whoever it faces. The roles are grouped by share of points: damage = hammer + ranged, mobile = harasser + skirmisher, hold = holder + anvil, then screen, support and transport. Counts are units (attached leaders and support characters not counted), models, total Objective Control (models x OC) and units costing 100 pts or less.
- **Winning lists.** `tools/winmix.js` runs the same scorer, headless, over every list in `meta_40k.json` (3 per faction, Listhammer faction pages, collected 2026-11-29). It writes `meta_winmix_40k.json`: quartiles, sorted values, how many winners have none of each group, and each used list's record, detachments, disposition and role mix. It keeps no list text and no player or event names. Lists outside 1,900-2,050 pts, or with more than 2 unmatched lines, are left out: 10 of 84 on 2026-12-12, leaving 74. The file ships through `stage_web --extras` like the other `meta_*` files and never goes in git. Without it the panel says so and Pip gets no block.
- **Comparison.** For each measure the panel shows the list's value, the winners' bottom quarter, median and top quarter, and the share of winners below it. Lists more than 50 pts off 2,000 have their unit, model and OC counts scaled to 2,000; the 100-pt unit count and the shares are not scaled. A measure is flagged only when it falls outside the middle half of winners. Same-faction winners are listed as examples, never as a trend.
- **Pip.** The analysis and plan prompts get a `WINNING-LIST MIX` block per army, tagged [Data]. Pip may use it only as a comparison in the list identity. A claim check on the plan card flags "light on X" or "heavy on X" when the measured percentile says otherwise. Evidence prompt version `pip-tactical-5`.
- **Limits.** These are winning lists only, so the panel describes what winners look like, not what makes a list win. Roles are measured from datasheets, not from how players use the units: for example, cheap 3-model squads can be tagged as screens. The panel is excluded in rules-only benchmark mode.
- **Age of Sigmar (2026-12-17).** `node tools/winmix.js <staged-dir> meta_winmix_aos.json aos` runs the same scorer over the 78 winning lists in `meta_aos.json` (Listhammer faction pages, collected 2026-11-29). 64 were used and 14 left out by the same rules. The page fetches `meta_winmix_<game>.json` for the game in play, and the summary carries `game`. Pip gets the WINNING-LIST MIX block for AoS lists too (prompt version pip-tactical-13). AoS has no transport role, so the AoS table leaves that row out. Orruk Warclans (the Big Waaagh! Army of Renown) is compared with the Ironjawz and Kruleboyz winners, because Listhammer files lists under each part; the examples are labelled by part and the panel says they are single-part lists (2026-12-18). Points are from the rules bundle (AoS export 2026-11-22), before the December Battlescroll, so the lists are measured at pre-December prices.

## December 2026 points from Wahapedia (2026-12-12)

Bryan approved a newer Wahapedia export. The container cannot reach wahapedia.ru, so only the points columns (`Datasheets_models_cost`, `Enhancements.cost`, `Detachments.dp`) of the 40K export updated 2026-12-11 22:06 were read through the built-in browser on Bryan's computer and patched into the existing compiled bundle by unit name (by order for repeated names). Everything else in the bundle (datasheets, abilities, detachments, stratagems, AoS) is still the 2026-11-23 export.
- 172 units, 16 enhancements and 4 detachment DP values changed across 18 factions (for example Morvenn Vahl 215 to 245; Rubricae Phalanx and Hexwarp Thrallband 3 to 2 DP).
- Wahapedia had not yet updated Orks, T'au Empire, Space Marines or Adeptus Custodes (their announced changes are missing, e.g. Stormsurge still 375). Space Marines were left untouched because repeated chapter datasheets could not be matched safely.
- `rules/index.json` gains `40k.points_update` {date, source, not_yet_on_wahapedia}. The page footer shows the points date next to the export date, and Pip's core rules gain a POINTS line naming the date and the factions not yet updated (`pointsNote` in `web/ground.js`, tested in `tests/js/balance_update.test.js`).

## December 2026 rules text from Wahapedia (2026-12-12)

The full 40K export (Wahapedia, updated 2026-12-11 22:06) was then read the same way, through the built-in browser on Bryan's computer (gzip and base64 in the page, decoded in the container), and compiled with the current `rules_build.build_40k`. The AoS files are unchanged (2026-11-22 export). The bundle now carries the December update's datasheets, points, army rules (for example Necron Reanimation Protocols in the Command phase, Strategic Commander on 18 factions), detachments and stratagems, except for Orks, T'au Empire, Space Marines and Adeptus Custodes, which Wahapedia had not updated yet. `rules/index.json` names those in `40k.not_yet_on_wahapedia`.
- Pip's core rules end with a FACTION DATA line built from the index (`dataNote` in `web/ground.js`): the export date, the factions not yet updated, and that the mission changes are still missing. For an older export it keeps the earlier wording and any `points_update`.
- The reported-change notes (`web/balance_notes.js`) step aside for factions whose data already has the update (`inData`): the prompt says to use the datasheets, and only the mission note stays. Factions not yet updated keep their [Unverified] notes.
- Tested in `tests/js/balance_update.test.js`.

## December 2026 rules for the last four factions (2026-12-16)

Wahapedia's 40K export updated 2026-12-15 11:53 was read the same way as on 2026-12-12 (built-in browser on Bryan's computer, gzip and base64 in the page, decoded in the container) and compiled with `rules_build.build_40k`. AoS files are unchanged.
- Orks, T'au Empire, Space Marines and Adeptus Custodes now carry the December update: compared with the 2026-12-11 export, 22 Ork, 33 Custodes, 6 T'au and 109 Space Marine points lines changed (for example Stormsurge 400 to 385, Nazdreg 165 to 175, Trukk 60 to 70), plus new datasheets (Da Red Gobbo's Squigmobile; two Space Marine units) and stratagem, enhancement and detachment-rule edits. Other factions also had smaller corrections (Imperial Knights, Chaos Space Marines, Chaos Daemons, Aeldari and others).
- `rules/index.json` no longer lists `40k.not_yet_on_wahapedia`, so the FACTION DATA line and the reported-change notes treat every faction as updated (no code change needed; `dataNote` and `inData` already handle an empty list).
- The Ork example builds' line prices (Nazdreg 175, Trukk 70, Battlewagon 170, Tankbustas 170, Nobz 110, Stormboyz 65) now match the compiled data.
- Mission changes from the update are still not in the data.

## Attached units in What If and conditional 40K effects (2026-12-12)

Merged from PR #40; ROADMAP "40K attached units and list comparisons" has the summary.
- **What If** compares detachments, upgrades and whole attached groups. Each group gets one baseline activation against each of the three costliest enemy targets, reported as expected wounds and, separately, the probability of removing the full target with its attached characters. Unit review's "Together" box now says "of wounds removed on average" and marks bodyguard-only targets.
- **Grants to attached units.** Deep Strike counts for a group when every member has it or one member's ability says "this unit has Deep Strike" (`WHRulesInPlay.hasDeepStrike`). Stealth from "while the bearer is leading a unit" applies only when that leader is attached. "Attacks that target this unit have -1 AP" worsens incoming AP by 1. Enhancements' rules are added to their bearer.
- **Conditions.** Tankbusta Hunter profiles only target MONSTER or VEHICLE units. Green Tide's two clauses, Riled Up and "while a NECRONS CHARACTER is leading this unit" are checked before a buff counts.
- **List check.** Pasted prices are used as given, with a note to recheck upgrade and equipment costs. The pass line now reads "no issues detected in the checks performed".
- **Pip.** Two 40K principles cover pricing attached units together and checking each effect's conditions. Evidence prompt version `pip-tactical-6`.

## Coaching, practice, objective contests and five-round replays (2026-12-12)

Merged from PRs #42-#45; ROADMAP "Coaching and practice", "Reviewing the decision process", "Objective contests and detachment checks" and "Five-round practice and paired replays" have the user guide and limits. What changes for data and Pip:
- **Practice history** (up to 120 attempts per game system) is kept in browser storage, or in memory when storage is blocked. It never enters the forecast ledger, benchmark inputs, forecast grades or any prompt.
- **Five-round replays** and paired build comparisons stay inside the active exercise. They are excluded from prompts, the outcome ledger, blind forecasts and benchmark mode, and supply no outcome labels.
- **Pip prompts.** "Use in full analysis" can attach one `CONDITIONAL OBJECTIVE EXERCISE` block (one marker, separate scoring windows, matched groups only) to the matchup prompt; a list comparison sends its current detachment checks and exercise only when asking Pip about that comparison. "Ask Pip to critique my plan" sends one decision packet (system, exercise, skill, position, choice and four written fields) and omits answer keys, results, later events, grades and history. The AoS conditional decision prompt now says a conditional VP figure is a known subtotal and must not be ranked or treated as zero. Rules-only benchmark mode excludes these tools. Evidence prompt version `pip-tactical-8`.
- **Tests.** All new modules use synthetic rosters, rule text and assistant responses (JS suite now 69 scripts). None of this measures forecast accuracy or player improvement.

### Paired practice comparisons · 12 December 2026

The six-pair review keeps twelve local replays in the active exercise. Each pair shares the same board, starting side and seed. A group is matched by army letter, group name and occurrence. The report separates opening order, incomplete mission awards, and group contributions through round three. Changing the scenario discards the previous series. No series results are persisted, sent to an assistant, used as labels or supplied to blind analysis. The existing evidence prompt version stays unchanged. These exercises use the same loaded profiles and rules limitations as the single replay. See the paired decision section in ROADMAP for scope and checks.

## Worked list-analysis examples checked against Pip's engines (2026-12-13)

An outside tournament analysis of the example Necron (Awakened Dynasty) and Ork lists quoted several numbers. Three are now pinned by tests so Pip's coaching can rely on them; the inputs are hand-typed profiles from the 2026-12-11 Wahapedia export (Orks there are still pre-December-update, so the Ork numbers carry that caveat).

- `tests/js/reanimation_threshold.test.js`: three Canoptek Wraiths (one missing 2 W) and a Technomancer hold 7 OC against 8. Reanimation Protocols (D3) returns a fourth Wraith for 9 OC with probability 1/3; with a Canoptek Reanimator beam within 3″ (extra D3) it is 8/9. Uses `WHRoundCommand.recovery` and `WHBattleExchange.alive`, so it also checks that the page's recovery order (heal the wounded model, then return casualties) gives these odds.
- `tests/test_ork_melee_checks.py`: Nazdreg plus 2/3/5 twin-killsaw Meganobz (riled, Bully Boyz Sustained Hits 1, all reaching melee) destroy a full Land Raider 12.6/24.0/50.4% and a Doomsday Ark 52.5/72.5/92.9% of the time in one activation. A charging Power Klaw Warboss leading Boyz in Green Tide averages 3.62 dead Terminators with Brutal But Kunnin' (+1 D) and 1.69 without.

Not adopted: claims that rest on sources we cannot read (the December Ork points, a named tournament result).

## Free tokens in the list check, and Reanimation odds before rolling (2026-12-14)

- **Free per-model tokens** (`web/free_wargear.js`, `WHFreeGear`). The 40K list check reads each datasheet's own option text of the form "For every N models in this unit, this unit can have 1 X" (in the 2026-12-11 export: Plasmacytes on Skorpekh and Ophydian Destroyers, Aspect Shrine tokens on 7 Aeldari units). When the unit's points lines have no "per X" cost and the list declares fewer than allowed, the check adds a note, for example "Skorpekh Destroyers: 1 Plasmacyte allowed at no points cost (1 per 3 models), none declared". Notes only, never a problem: leaving a token out is legal. Other free wargear swaps aren't flagged. The note reaches Pip through the evidence contract (`list_check.notes`); prompt version pip-tactical-9.
- **Reanimation odds** (`WHRoundCommand.recoveryOdds`). Before each Necron recovery roll in the five-round replay, the event states the exact chance (every D3, plus the beam D3) of returning a model, with and without a Canoptek Reanimator beam. If the group is within 3″ of a marker it does not control and is not Battle-shocked, it also gives the chance of reaching the OC needed to take that marker before the end-of-Command-phase check (other friendly OC there is kept, enemy OC must be exceeded). The page treats the group as a point; whether returning models fit in range is left to the player, and the text says so. Tests: `tests/js/reanimation_threshold.test.js`, `tests/js/round_decisions.test.js`.

## Coaching record and Today (R1, 2026-12-14)

`web/coach_record.js` (WHRecord) keeps one personal coaching record per browser. Inside the Claude viewer it also syncs to the signed-in person's private documents (`data/users/<id>/profile` and one `att-<attemptId>` document per attempt), so the same record appears on phone and desktop. It needs the page's `db` and `user` capabilities. If they are missing or a write is refused, the record stays in `localStorage` (`pip-record-v2`) and the label says so. Nothing is sent anywhere else.

- **Attempts** keep the existing practice fields and add the position type (`family` = skill, title and whether the fact was changed, ignoring unit names), the rules bundle (edition, export date and snapshot hash from `rules/index.json`) and the saved army version, when the list on screen matches one.
- **Seen positions.** The first answer on a position type is counted as new. A different position of a type already seen is "familiar", and the same position is a retry. This list survives compaction: after 600 attempts per system, older attempts lose their notes but keep their counts.
- **Older practice** (`pip-practice-v1-<game>`, the last 120 per system) is copied in once and labelled. It never recorded position types, so it is counted separately and cannot mark a type as new.
- **My armies.** Saving a list creates a version. Each list line gets an id that is kept when lines are reordered, when identical squads swap places and when a unit's size changes. Unchanged text adds no version.
- **Recommendations** come in a fixed order, each with its reason: follow-ups from a bookmarked game decision; misses at 75% confidence or more; misses older than 20 hours; the changed-fact version of a position solved more than 20 hours ago; the least practised skill before a planned game; position types not yet seen; then the least recently practised skill. A recommendation stays until a later correct answer on that skill. Skipping it changes nothing.
- **Games** hold a date, opponent army, mission, one goal, the result and your own rating of the goal. A bookmark records round, phase, score, what you did, what you considered, what you knew and what you didn't, and adds a follow-up for the chosen skill. Only a correct drill answer on a position you had not seen closes it. A wrong answer, a retry of the same position or a familiar position is counted under `tries` and leaves the follow-up open and first in the queue (fixed 2026-12-16).
- **Progress** shows counts with denominators by skill: new position types met, familiar types met, retries, confident misses and older practice. Goal ratings are labelled as your own view. There is no rating or level.
- **Backup.** Export writes a JSON file through the viewer's download prompt, or a normal download in the local copy. Import validates the whole file first and merges it. Existing entries are kept, and a damaged file changes nothing. Erase removes every record here and in private storage after a second click.

Two new exercises join Practice. **Is the beam needed here?** (40K, Necron armies only) uses a Technomancer leading six Canoptek Wraiths at 7 OC against 8. Its odds come from the replay's Reanimation helper: 1 in 3 alone and 8 in 9 with the Reanimator's beam. The changed fact, one fewer wound lost, gives 2 in 3 and certain. **Charge now or hold?** (AoS) gives a stated 4 VP reward and 3 VP punishment. At 9″ the charge needs 9+ (27.8%, average −1.06 VP, so hold). At 7″ it needs 7+ (58.3%, +1.08 VP, so charge). Both carry reasoning checks and are pinned in `tests/js/coach_exercises.test.js`.

## Course, quick check, army books and new practice families (R2, 2026-12-14)

`web/curriculum.js` (WHCurriculum) defines eight competencies and an eight-module course for each system. Each module states an objective, a prerequisite, the drill skills that practise it, a table cue and a related tool. Module text is Pip's coaching judgment. Answers always come from the drills.

- **Evidence states** come only from the coaching record. Introduced means one answer. Practised means three. Independent means right first answers on three different position types over two dates, with the latest answer for each of the module's skills right; retries and older practice don't count. Supported at the table also needs a game follow-up for one of its skills answered right. Needs more evidence means three or more answers with the latest one wrong. Rules changed flags a module whose newest evidence was answered under a different rules export. There is no score or level.
- **Quick check**: one first position per module that has drills (seven per system, because the list-change module is practised through What If). It can be skipped. A miss only marks where to start.
- **Glossary**: twelve coaching terms shown in Today.

`web/army_book.js` (WHArmyBook) sits at the top of Learn my army. It shows three coaching themes for Necrons, Orks, Orruk Warclans or Soulblight Gravelords (generic themes for other armies), each group's job from the matched list, buttons for practice families that use that kind of unit (by name and tags, only when that family exists for the list), and a free-text note per unit. Notes are kept in the coaching record by system, army and unit name, so reordering or editing the list keeps them.

New practice families, each with a changed fact, reasoning checks and a stated source (shown with the feedback), pinned in `tests/js/curriculum.test.js`:

| System | Family | Numbers |
| --- | --- | --- |
| 40K | Battle-shock: shoot them below half? | Command-phase helper. Ld 7+ fails 15/36, so 41.7% × 5 VP = 2.08 against a certain 2 VP. Ld 6+ fails 10/36, giving 1.39. Assumes no Insane Bravery. |
| 40K | Reserves: can they arrive here? | `tactics.reserves`, Deep Strike in round 2: 9″ is legal, 8″ is not. |
| 40K | Precision: can you snipe the leader? | `tactics.precision`: allowed with the Character visible, not with only the bodyguard visible. |
| 40K | Endgame: does the old marker still score? | Mission planner windows: round 3 checks at the end of the Command phase, round 5 at the end of the turn. |
| AoS | Magic: cast into an unbinder? | `castOdds(7)`: 58.3% cast, 44.8% takes effect; with +1, 58.3%. |
| AoS | Banish it or cast? | Banish 8+ = 41.7% against cast 7+ = 58.3%; banish 6+ = 72.2%. |
| AoS | Deployment: how far back? | 18″ against a 10″ move leaves 8″, needing 8+ (41.7%); 22″ needs 12+ (2.8%). |
| AoS | Commands: re-roll the charge? | Forward to Victory on a failed 9: 27.8% × 4 = 1.11 against 1 VP kept; on a 10: 0.67. |
| AoS | Movement: run, then charge? | Core restriction, unless a warscroll allows running and charging. |
| AoS | Damage: Rend or accuracy? | Attack kernel: 3+/3+ Rend 0 against 4+/3+ Rend 1. Against a 3+ save that is 0.148 against 0.167; against a 6+ save, 0.370 against 0.333. |

40K now has 12 position families across the four armies (Orks 10, Necrons 11, because the beam and Nazdreg families are army-specific). AoS has 12 for both AoS armies. Families are not reviewed by a second person; tactical framing is Pip's judgment and the arithmetic is tested.

## Weekly refresh (2026-12-13): collected, waiting for download

Unattended run. Everything was collected in the built-in browser and is held in its localStorage; nothing was downloaded,
because no one was there to approve a download. `data/private/` is not in the cloud workspace, so the page data, the
unit-frequency files and the published page are unchanged. Listhammer was not read (its robots.txt still disallows
Claude; see 2026-12-08).

- **Herald results** (`__refresh_20261213_40k`, `__refresh_20261213_aos` on tabletop-herald.com), singles events with
  8+ ranked players finished 7-13 Dec, all on 12 Dec: 40K 3 events, 42 players, 63 games (3. Anhalt Battle, Taunus
  Takedown V, Tabletop Nord Weihnachtsturnier); AoS 2 events, 36 players, 47 games (33th Blue and White Wolves Games
  Clash, Fumble Bowle VII). Every pairing matched a ranked player and every W/L/D pair agreed. Battle points were read
  for some games only. Two 40K events are stored but marked `skip`: 11. Editions Bootcamp 5 (round 3 had no results
  yet; 8 of 10 players show no army) and 4. Gamerook (6 ranked players). Team and 2 vs 2 events were left out.
- **Army lists** (`__refresh_20261213_lists`): 43 40K lists from the 3 events and 37 AoS lists from the 2 events, every
  list on the public Lists tab.
- **Tabletop Titans** (`__tt_20261213` on youtube.com): one new 11th-edition battle report, Custodes v Grey Knights
  (published 12 Dec, 565 transcript segments). Not in the frozen fresh-game set. Once saved to
  `transcripts_tabletop_titans/` it becomes development material like the rest of that catalogue.

**Fixes to the 2026-12-06 collection (still waiting in localStorage).**
- Some Herald cards carry a painting badge ("Battle ready") before the army; that run stored the badge as the army for
  all 12 players of 5. AoS Hansecup. The event was collected again and replaced; its results are unchanged.
- That run's list cleaner replaced unit names with "List (N Points)" in 38 of 159 lists (German app exports) and kept
  some player-written list titles and notes. All 159 lists were read again with the new cleaner.

**Collector.** `tools/herald_collect.js` now has `heraldEvent` and `heraldLists` for the current site (German pages,
cards without @handles). Players are kept only as SHA-256 prefixes of event id + name; list texts lose the dialog
header, any free text above the list and the list title. Dialogs that open late are read again (a single fast pass
lost about 1 list in 6). `tests/js/herald_clean.test.js` checks the cleaner on synthetic texts.

Checks: `pytest` 50 passed; 86 JS test scripts passed after merging main (R2). The staged page (main before R2, rules bundle from the published page)
loaded the 40K and AoS examples at 400 px and 1280 px with no script errors and no horizontal overflow.

## Scenario contract, grades, challenges and priority branches (R3, 2026-12-14)

- `web/scenario_contract.js` (WHScenarioContract; until 2026-12-22 it was also called WHScenario, which replaced the Scenario sub-tab's module from 2026-12-16 on, so that sub-tab did not open) checks every practice case from `practice.js` before it is offered. A case needs an id, a skill, a title, a scene, a question, 2 to 6 distinct choices, an answer that is one of them, an explanation, a table cue, a source string and a grade. `accepted`, when present, lists the right choices and must include the answer. A case may accept every choice only if it is marked as a tie. The position and question may not contain answer words ("correct answer", "best answer" and similar) or repeat the explanation. A failing case is dropped and is never shown. `tests/js/scenario_contract.test.js` runs every case for the four personal armies, every 40K Force Disposition pairing and every AoS battleplan, and expects no drops.
- Grades, set per skill in `BY_SKILL` and shown as "Grade · …" in feedback. **exact**: right under the stated facts (calculations, rule look-ups: Scoring, Delivery, Resources, Timing, Battle-shock, Reserves, Precision, Endgame, Magic, Banish, Movement, Damage). **conditional**: right under the stated assumption (Priority, Trading, Deployment, Commands). **judgment**: Pip's planning judgment, open to challenge (Denial, Roles, Counterplay, and any new skill). The attempt stores its grade.
- Accepted answers. The AoS Priority family has a third position in which the reply costs 2 VP, the same as the commit gains. Both plans are accepted, and feedback shows "Also accepted".
- Challenge this feedback. The reason can be: the rules differ, a fact is missing, another choice is also right, or the wording is unclear. An optional note can be added (up to 300 characters). The challenge is saved on the attempt as `dispute {reason, note, at, status}` in the private record (WHRecord.dispute / withdraw / disputes), or in local history without the record. While the status is `open`, the attempt is left out of progress counts, course evidence, the quick check and recommendations. Progress shows how many answers are challenged. Withdrawing the challenge sets the status to `withdrawn`, and the attempt counts again.
- Timing lessons. 40K "Which fight comes first?": the charging unit fights first, and the active player starts the Fights First sequence. This comes from the core rules summary in `ground.js`, and the changed fact moves the charge to the opponent's turn. AoS "How many turns in a row?": you go second in round 2 and first in round 3, which gives two turns in a row. The changed fact gives the opponent the first turn, which gives one.
- AoS priority branches in the five-round replay (`round_game.js`). `cfg.priority` names who takes the first turn in rounds 2 to 5. An unset round repeats the round 1 choice, which is the old fixed order. Each AoS frame carries `priority {lead, double, chosen}`, and the map labels the second of two turns in a row. 40K ignores `cfg.priority`. Priority is not rolled: the player sets each branch under "Priority in rounds 2–5".
- Critique grounding (`decision_critique.js`). A review that uses a number (distance, VP, dice, wounds) that is not in the submitted decision is rejected with `ungrounded_critique`. The prompt states this rule.

## Measuring lessons, move step-through and plan first (R4, 2026-12-14)

- **Measuring** (`web/board_lessons.js`, WHBoardLessons, skill "Measuring" in practice). There are four authored boards per system, each with two positions, and each is drawn as an SVG with a text description. Bases are round, with sizes in mm (radius = mm ÷ 25.4 ÷ 2). Terrain is solid rectangles only. Control range is 3″, measured from the base edge to the marker's centre (an exercise convention, stated on the board).
  - Routes come from a 16-direction grid at 0.1″, which runs about 1% longer than a true straight line. Terrain and the board edge are padded by the moving base. Each no-go circle keeps the moving model's centre at least its stated distance plus both base radii from a screening model.
  - Reach: the 40K and AoS boards are the same. With a move of 8″, 2 of 5 models reach. With a move of 10″, all 5 do. No route is within 0.3″ of the move.
  - Screen: the no-go distance is 2″ in 40K and 3″ in AoS, stated as an exercise input. The closed screen holds. The screen with a gap lets the enemy through with a 9.1″ route against a 10″ move.
  - Contact: measured from closest base edge to closest base edge. Odds come from `tactics.chargeChance` (40K: the roll must reach the gap) and `aos_play` chargeChance (AoS: finish within ½″). In the first position, X's centre is farther away but its edge is closer, so X is more likely: 40K 42% against 28%, AoS 58% against 42%. Only contact is graded. Placement and the fight are not.
  - Control: OC (or Control) is 2 for each of your five models and 5 for theirs, with 3 of your models within range. Losing two models from outside the range keeps the marker at 6 to 5. Losing three cannot keep it: 4 to 5 at best.
  - Not modelled: coherency, deployment zones, vertical distances, pile-in and consolidation, which models fight, and terrain rules beyond solid. Grades: reach, contact and control are exact. Screen is conditional, because the no-go distance is an input.
- **Step through the moves** (`web/game_stepper.js`, WHGameStepper). Every record in Games → Transcript import gets a "Step through the moves" button.
  - Steps: deployment and reserves come first, then events in extraction order (round-0 and Deployment events first). Events with no unit and no text are dropped.
  - Score and losses: shown only for completed rounds (round_vp and destroyed with round < current). The final result appears at the last step.
  - Guess mode: each move is withheld until the player picks the unit they expect to act. A guess counts as right when the names match loosely, case- and punctuation-insensitive, with one name containing the other. The tally is not saved.
  - Controls: buttons, round jumps and arrow, Home and End keys. Sides are shown by faction only.
  - Extraction: the prompt now asks for 30 to 150 events, one per unit action, each kept in its round and phase.
- **Plan first** (`round_ui.js`). An option in the five-round viewer. Before each of your turns, it asks what the selected group should do (hold or approach a marker), then shows the automatic move beside it. When the two differ, "Test my plan with the same dice" runs the existing order comparison. Opponent turns are not asked about, and Skip advances without a plan.

## Map observations in game records · 13 December 2026 (America/Denver)

`web/game_map.js` rebuilds a read-only snapshot from the deployment observations
and revealed event prefix. `web/game_map_view.js` renders that snapshot without
calling an assistant or rules engine. The stepper retains optional per-event
`spatial` fields; the version-1 schema is documented in `docs/GAME_MAP.md`.

Existing records remain unchanged. Their measured positions stay unknown; a
small set of literal completed-move phrases can identify an inferred schematic
region with the original wording shown as evidence. New extraction requests
stable unit IDs and explicitly reported positions, regions, status and control
changes with short evidence quotes. It never requests guessed coordinates,
default terrain or a reconstructed legal route. The full request's UTF-8 byte
length is checked against the assistant limit before submission.

Round-only destroyed summaries enter at the next observed round (or final
summary), not at an invented action within the round. Applying these observations
chronologically keeps IDs stable and permits a later explicitly recorded return.
The renderer separates coordinate endpoints from supplied route waypoints and
offsets crowded labels with pins back to the unchanged points. No base size,
coherency, line of sight, range, objective award or tactical quality follows from
these display coordinates. Personal game records and map observations remain
outside the pregame forecast and benchmark inputs. No source game or private
rules bundle was added to the repository.

## Games replay cutoff and revisions · December 13, 2026

The replay now builds guess choices from the roster and the revealed prefix.
Independent evidence and delayed disclosures use the [v2 observation contract](GAME_MAP.md).
Repeated extraction retains the earlier record. Exact, unambiguous matches can
carry corrections between source revisions. Neither import time nor array index
is a decision identity. No new game data enters forecast prompts or benchmarks.

Chromium checks at 400 and 1366 pixels used synthetic 40K and AoS catalogs.
These included a long roster, a crowded marker, unknowns, measured and
schematic boards, a pending guess, and keyboard and touch navigation.
The public viewer observed during this check showed build ea50f1919def,
rules export 2026-12-11 22:06:35. The permitted compiled release catalog,
aggregate files and a signed-in publishing session were unavailable.

## Reviewing and practising a recorded move · December 13, 2026

Games now opens either Study or Decision practice without opening a full result.
A replay stays pinned when a new database snapshot arrives. A personal attempt
records the original answer, optional confidence, matching saved army if found,
source, extraction, map revision, target and cutoff. Reveal, self-review and
assistant feedback are separate fields. Reopening an exposed source cannot
turn a retry into a blind attempt. A bookmarked decision reopens its own map
or explicitly requests the missing version. The Ledger and Today can suggest a
drill for a self-identified gap. These attempts supply no forecast labels.

Personal edits are separate private documents under data/users/<id>/map-…
and local cache entries. A new edit references its parents and retains both
branches of a conflict. Device-only backup imports never populate the shared
games collection. Transcript enrichment checks the full source hash before
submitting and creates a separate extraction. A restored game on another
device needs the same source or its replay backup. The Today backup holds the
coaching history separately. The private database checks used test doubles.
See [Games map](GAME_MAP.md) for timing, persistence and limitations.

## VTT simulation imports · December 13, 2026

Games accepts resolved coach-replay v1 exports from the full autonomous
[VTT spectator](https://github.com/BMcKernan87/warhammer-vtt/pull/312).
The importer checks the version, simulation provenance, units, references,
timing, coordinates, rolls, final state and integrity before adding a device
copy. The replay retains model and dice detail, reports the score from each
frame and presents the recorded phase order for the selected system. It
creates no shared game or forecast label. A repeated file reuses its revision.
When reconciling edits, a changed event ID now requires review even if the
replacement action has identical text.

Synthetic fixtures for both systems cover malformed imports, independent
control and score, rewind, model health, routes and backup restoration. Nine
generated VTT simulations matched the source at all 1,501 frames. This checks
the transfer of simulated facts. It does not establish competitive accuracy
or rules completeness. See [Games map](GAME_MAP.md) for limits and usage.

## Opponents, playbooks, battle cards and list experiments (R5, 2026-12-14)

- **Opponent portfolio** (`web/portfolio.js`, WHPortfolio). Four opposing plans per system. 40K: gunline (T’au Empire, Kauyon), elite (Adeptus Custodes, Lions of the Emperor), horde (Astra Militarum, Combined Arms), rush (World Eaters, Berzerker Warband). AoS: elite (Stormcast Eternals), ranged (Kharadron Overlords), horde (Gloomspite Gitz), skirmish (Sylvaneth). Each plan states its goals, its replies to common moves, what it punishes and which practice skills fit it. Unit names are checked against the rules bundle; points are not checked and the lists are not claimed to be strong. `asArmy` returns the army shape that the matchup page loads.
- **Playbooks** (`web/prep.js`, WHPrep; stored by `WHRecord.savePlaybook`). Plan first: only the plan is asked until it is written. Then the branches show: opening, enemy reply and revision trigger going first and going second, the sign of failure, the endgame task, unverified points and one practice focus. `missing()` lists empty fields; Pip does not fill them.
- **Battle cards**. `cardText` builds a short text card from a playbook (versions kept). The card names the army and version saved with the playbook (`planArmy`), never the army currently selected; a playbook without a saved army reads "army not recorded" and a deleted army "army no longer saved" (fixed 2026-12-16). "Rehearse a 60-second brief" runs a timer. "Save as text" uses the downloads capability (blob link outside the viewer); Print uses print CSS.
- **List experiments** (`WHRecord.saveExperiment`, max 40). Needs a hypothesis, the before and after lists. `diff` shows added and removed lines and flags lines outside the stated change. Observations are text plus supports / against / unclear. Experiments and playbooks live in the private profile doc and the JSON backup; `validate` accepts records without them.
- **Practice clock** (`practice.js`). No clock, 60 or 90 seconds. Attempts store `timed {limit, used}` and feedback says how long the answer took. Running out of time does not change the grade.
- **Transcript import** (`web/game_import.js`, WHGameImport). The Games tab accepts several files and extracts them one at a time, with a status line per file and "Stop after this file". `plan()` skips: the 23 preregistered held-out videos ("kept private for the blind evaluation"), files without " vs " in the name, files under 5,000 bytes, files already imported (by source name or hash), other copies of the same video id, and War Room re-runs of a game already picked.

## Alternative orders on the Games map

An alternative stores the system, source hash, game, extraction and map
revision, decision event, preceding event and player-selected inputs.
Holding, moving, changing targets and choosing the next activation all use
the visible replay prefix. Branches occupy independent private coaching
documents and are included in coaching backups. Re-saving the same plan
at the same decision reuses it. The original game, forecasts and source
observations receive no branch writes.

Measured comparisons use marker-to-marker geometry. Schematic comparisons
retain regions. VTT simulations can supply observed command-point balances
on either side of a decision. The proposal’s resource use and the opponent’s
reply are player declarations. No simulation runs for an alternative.
See [Games map](GAME_MAP.md#trying-an-alternative-at-a-decision) for use and
limitations.

## VTT model inspection and range practice · December 14, 2026

The [model lesson](GAME_MAP.md#inspect-models-and-practise-objective-range)
uses the selected unit’s original model deltas and independent position,
status and health observations through the revealed frame. The inspector
shares the importer's version and unit checks. It stores no additional
observations, quiz history or personal data. Existing coach-replay v1 imports
and replay backups work without a migration.

`web/game_models.js` follows the VTT practice
[objective test](https://github.com/BMcKernan87/warhammer-vtt/blob/a12515e90aa6c64776a794e932d97f12e1de3a72/src/domain/scoring.ts)
and [base geometry](https://github.com/BMcKernan87/warhammer-vtt/blob/a12515e90aa6c64776a794e932d97f12e1de3a72/src/domain/terrain.ts)
for round bases. From the distance in inches between model and marker centres,
subtract both radii in inches and clamp overlap to zero. The test uses the
VTT's 3″ threshold with its 0.000001″ tolerance. A tie at 3″ is inside.
Within 10⁻¹²″ of the outer tolerance boundary the answer is unresolved because
pixel conversion can change the comparison. The activity and ownership of a
marker are independent of this calculation. The 40K and AoS review prompts
ask about their own scoring conditions.

## Selected frame review · December 14, 2026

The [frame reviewer](GAME_MAP.md#reviewing-a-local-screenshot-or-video-frame)
accepts a local still or a manually selected video time. The browser checks
the type, dimensions, supported time and known held-out filename IDs. It
never fetches a video URL. A matched image patch is a suggestion only. The
reviewer writes an approved region through the existing per-user correction
history with an event ID, frame reference, evidence and estimate provenance.
Confirming an observed return adds a distinct status observation. Rewinding
or restoring a backup cannot replay the media.

An optional rectangle excludes broadcast panels when assigning board thirds.
It requires a complete overhead view. Both axes must span at least a tenth
of the image to avoid accidental tiny selections. The matching inputs and
frame digest stay unchanged. The edges are recorded as percentages in the
approved estimate's evidence. A changed rectangle invalidates approval
and any machine mark. Older estimates remain readable. An off-board mark
cannot establish a region even through a manual override.

The [private evaluation tool](FRAME_EVALUATION.md) runs independently of the
Games page. Its labels contain reduced images and must stay private. The
synthetic set yielded six region suggestions on 22 pairs. Four were correct
and two were lookalike substitutions. Ten pairs correctly had no region hint
and six visible targets needed manual entry. No representative footage or
paired human timings were supplied. This experiment establishes neither
real-world accuracy nor a reduction in review effort.

### Optional interval review · December 15, 2026

After a direct miss in Study, `game_frame_motion.js` can examine 2–29
additional reduced images in chronological order from the same local clip.
The reviewer requests this explicitly. All requested offsets lie strictly
between the prior hand mark and the current approved time limit. The
algorithm looks for a change at the mark, temporary covering near pickup
and placement and a single new area with similar colours that settles
later. It uses the selected board rectangle. It withholds a point for a
widespread view change, unclear pickup or competing placements.

Colour and timing cannot prove identity. A hand, similar miniatures,
temporary placement or an unobserved cut between samples can mislead it.
It supplies a reviewable endpoint only. An approved estimate adds the
interval and sample count to the existing position evidence. Intermediate
pixels stay out of the record and cannot become automatic references.
The separate [evaluation tool](FRAME_EVALUATION.md) can include intermediate
pixels in a private label export. Never commit that file.

### Squad identity and returning views · December 15, 2026

In Study, the [identity check](GAME_MAP.md#when-two-squads-look-alike-or-the-camera-cuts-away)
samples 2–29 intermediate times over 1.5–90 seconds in one open video.
The prior hand mark and optional comparison mark are normalized to the
whole image. The marks must be at least ten reduced pixels apart.
The check compares distributed edges within the selected board and
local appearance around the marks. It can recognize one sampled loss
of the overhead view. A displacement across that gap is unresolved.
Even a perfect visual match cannot establish identity across an unseen
exchange. The reviewer must verify the numbered unit.

The optional comparison point and any accepted check details are text
in the existing position evidence. The other squad receives no update.
Only an explicit return confirmation can add a status observation. The
session remembers checks against the prior reference to prevent a failed
check from reverting to a two-frame hint. Neither those flags nor decoded
images enter the record. The same image checks run independently of the
40K and AoS rules and cannot update score or control.

### Local movement scan · December 15, 2026

The optional [scan queue](GAME_MAP.md#scan-a-video-for-possible-moves)
accepts a fixed overhead reference, its normalized board rectangle and a
4–600 second interval from a local video. The reference and all requested
offsets must respect a known action cutoff. The standalone tool has no game
context. The reader can retry a blank decode or a backward seek stuck at
the end of a video. A retry uses the same local file and requested time.

The scan samples once per second from the start, keeping at most 16 reduced
frames for overlapping comparisons. An unclear or unregistered sample
breaks continuity. Within a fixed view, small areas that settle after a
change supply possible origins for the existing pickup and placement
check. Local contrast, nearby motion and similarity of the endpoint
patches can rule out a pair. At least one endpoint must have enough space
for a full surrounding sample. Nearby overlapping duplicates are combined.
At most 30 candidate intervals appear in chronological order.

These are review cues. A brief cut between samples can go unseen. A
temporary placement can look final, and hands or similar miniatures can
create false matches. There is no claim of complete movement coverage,
identity, rules legality, scoring or saved review time.

The queue holds times and two image-relative marks. No clip, candidate
or pixel array enters a game, a backup or an assistant request. A chosen
time opens the usual manual frame editor with its approvals reset. Only
an accepted correction uses the existing position evidence. The separate
tool can export `pip-movement-times-v1` with a list of `intervals`, each
containing `start` and `end` in seconds. It omits filenames, marks and
pixels. This is a private list of time offsets, never a game import.

## Replay lessons in a later tabletop game · December 14, 2026

The [tabletop follow-up](GAME_MAP.md#take-a-lesson-to-the-table) extends
the existing private v2 coaching record. Older attempts and games need no
migration. A revealed attempt with a written lesson can be selected in
Today or pinned from Games. The optional `profile.lessonPins` keeps one
selection or explicit clear per system. A planned game's `tableLesson`
keeps its own attempt ID, lesson text, source hash, game ID, extraction,
map revision, cutoff and event. A new selection cannot replace a linked
lesson. If both sides identify a saved army, the army IDs must match.

Planning dates use the local calendar. A cue can be attached to an upcoming
unreviewed plan. From the game date onward a report can include a note of
up to 240 characters and one of `used`, `missed`, `no-chance` or blank.
Counts use one report per linked game. Upcoming games are separate.
Recommendations use the latest used or missed report per attempt. A miss
can bring back an existing skill drill after earlier practice. Self-reports
stay separate from drill grades, model inputs and the game's outcome.

Where available, practice and planning each retain the loaded rules
edition, update date and short export hash. These identify Pip's data
at the time of entry. The actual tabletop rules remain unverified.
Private sync writes attempts first, then stores each linked game and
system pin under separate `table-…` and `cue-…` documents in the same
private collection. Answering a drill on another device does not rewrite
those documents. Two offline devices editing the same report can still
overwrite each other's changes. Backup merge checks the cue against its
original attempt and rejects conflicting links before applying changes. Replay files do not carry
coaching notes. Local persistence and private sync tests use synthetic
records and a simulated private store.

## Comparing recorded model routes · December 14, 2026

[Compare routes](GAME_MAP.md#compare-recorded-model-routes) reads the existing
coach-replay v1 source deltas. The two supported practice version pairs are
unchanged. Only a recorded path for an acting model alive before and after
that action qualifies. Check the command and phase against the relevant
[40K or AoS practice sequence](https://github.com/BMcKernan87/warhammer-vtt/blob/a12515e90aa6c64776a794e932d97f12e1de3a72/src/domain/autonomousMatch.ts).
A missing path, a model returning to play, or a change in the group centre
cannot supply a route. Neither corrections nor alternative orders alter it.

The VTT [exporter](https://github.com/BMcKernan87/warhammer-vtt/blob/a12515e90aa6c64776a794e932d97f12e1de3a72/src/domain/coachReplay.ts)
has already converted offsets at 20 pixels per inch to absolute points in
inches. As in [modelRouteDistance](https://github.com/BMcKernan87/warhammer-vtt/blob/a12515e90aa6c64776a794e932d97f12e1de3a72/src/domain/aiFormationMovement.ts),
sum the Euclidean distances between consecutive points before rounding.
Compare totals to the nearest 0.01″, allowing 10⁻¹²″ for floating-point
noise at rounding boundaries. Equal displayed totals tie. Report the
difference between displayed totals. Extra distance is the unrounded
total less the straight distance, clamped at zero and then rounded.
These are planar centre measurements, including for oval bases. Rotation,
terrain, vertical travel, faction exceptions and legal movement remain
unresolved. No routes are generated or saved by this lesson.

## Formation spacing and contact · December 14, 2026

The [coherency exercise](GAME_MAP.md#check-coherency-and-base-contact) follows
the pinned VTT [coherencyError and approximateBaseGap](https://github.com/BMcKernan87/warhammer-vtt/blob/a12515e90aa6c64776a794e932d97f12e1de3a72/src/domain/terrain.ts)
on the two supported coach-replay v1 practice versions. The inspector reads
a single source unit at the revealed step, before group corrections. It
keeps the original model numbers through losses and returns. No new replay
fields or persistent records are needed.

| Practice version | Neighbours per survivor | Whole formation |
| --- | --- | --- |
| 40K 11e | At least one within 2″ | One connected group and every pair within 9″ |
| AoS 4e | At least one within 0.5″, or two with seven or more survivors | One connected group |

An optional trial excludes one living model and rebuilds all links and
counts. A lone survivor needs no neighbour. The exercise has no rule for
deciding which model can be removed. AoS allocated damage and individual
40K wounds stay as recorded. Only models alive at the cutoff participate.

Use the distance between centres in exported inches less each base radius
in inches. Within 10⁻⁹″ of tangency, display zero and mark physical contact.
Greater overlaps and living non-round bases leave the whole exercise
unresolved, even when the selected trial would omit the questionable base.
The neighbour limit includes the VTT’s 10⁻⁶″ tolerance. The 40K span test
has no such tolerance. Withhold a grade within 10⁻¹²″ of either comparison
boundary because converting from pixels can flip the result. Decide from
unrounded gaps before formatting. Height, terrain, faction exceptions,
enemy engagement and action legality remain outside this check.

## Enemy screens in VTT practice · December 14, 2026

[Enemy screen](GAME_MAP.md#test-an-enemy-screen) pairs two source formations
at the same revealed step. It reads placements from model deltas and uses
the inspector’s replay and practice version checks. Destroyed models are
excluded. Group corrections and alternative orders never move these bases.
Only the selected enemy contributes to a trial.

The [VTT movement checks](https://github.com/BMcKernan87/warhammer-vtt/blob/a12515e90aa6c64776a794e932d97f12e1de3a72/src/domain/turnEngine.ts)
test the closest opposing pair at the start. The [path check](https://github.com/BMcKernan87/warhammer-vtt/blob/a12515e90aa6c64776a794e932d97f12e1de3a72/src/domain/legalMovement.ts)
projects every living enemy centre onto the chosen model’s closed line
segment. Subtract both round base radii from each centre distance and keep
the smallest gap. Measure the endpoint independently. The closest enemy can
change along the line. The shaded area includes the moving base radius.

The practice distances are 2″ in 40K and 3″ in AoS. The strict movement
comparison subtracts 0.001 pixels at 20 pixels per inch. The pinned
[melee comparison](https://github.com/BMcKernan87/warhammer-vtt/blob/a12515e90aa6c64776a794e932d97f12e1de3a72/src/domain/meleeMovement.ts)
includes 0.000001″ above the distance. Withhold a result in the disagreement
interval with a further 10⁻¹²″ rounding guard. Off-board trials, incomplete
placements, living oval bases and recorded overlap beyond 10⁻⁹″ also receive
no grade. No movement allowance, terrain, ability, legal action or unit
coherency follows from this calculation.

## Formation decisions in VTT practice

Three [model exercises](GAME_MAP.md#compare-two-paths-through-enemy-screens)
reuse the existing coach-replay v1 simulation and version checks. During a
pending guess they use only the revealed source frame and earlier model
deltas. Switching exercises discards the old controls, answers and diagrams.
Trials are local to the inspector. They add no record fields, correction,
forecast inputs, coaching attempts or scoring events.

- **Detour** checks a coherent formation of round bases against one or more
  selected opposing units. Each living member follows the same translation.
  The bend is a perpendicular offset from the midpoint of the direct route.
  This keeps every internal distance fixed even at the bend. Each leg reuses
  the [enemy screen comparison](#enemy-screens-in-vtt-practice--december-14-2026)
  independently for each moving model and selected opponent. A path is clear
  only if every segment is clear, including both endpoints. Gaps use the
  original coordinates. Disputed boundaries, unsupported bases, overlapping
  starts and off-board trials get no grade. The inputs are distances for
  practice. A clear path alone cannot establish movement legality.
- **Marker count** checks two units from the same step against the same
  source marker. Each uses the existing round-base range check independently.
  The closest base is the one with the smallest non-negative edge gap, with
  ties broken by original badge order. A hypothetical omission subtracts
  one only if the omitted base was within range. No other base moves.
- **Loss choice** checks two separate omissions from the selected unit.
  Each calls the existing [formation check](#formation-spacing-and-contact--december-14-2026)
  with the surviving count, including the AoS change at seven. The exercise
  prioritizes a connected, coherent unit. Only when both alternatives pass
  does the count of bases in marker range decide between them. The exercise
  cannot determine which model must take damage or how many points it scores.

Regression tests cover hidden deployments, rewind, wrong versions, changing
the selected opponents, ties and overlays. The six synthetic practice
recordings provided 9,844 supported path comparisons, 987 two-unit marker
comparisons and 16,324 casualty comparisons against the pinned VTT movement,
scoring and coherency functions. These checks measure agreement with that
simulation. They do not validate real match outcomes or coaching effectiveness.

## Terrain clearance in VTT practice

[Detour](GAME_MAP.md#practise-terrain-clearance) uses the source board’s
initial rectangles and the selected formation at the revealed step. The
[coach-replay v1 export](https://github.com/BMcKernan87/warhammer-vtt/blob/a12515e90aa6c64776a794e932d97f12e1de3a72/src/domain/coachReplay.ts)
omits blocking and decorative classifications. Terrain mode therefore
states the assumption that all recorded rectangles block. It never infers
properties from a name. T numbers follow source order, including duplicate
names. Source records, annotations and guesses are unchanged.

For every living round base, test the direct segment and each leg of the
detour against every footprint. Following the VTT’s
[formation movement](https://github.com/BMcKernan87/warhammer-vtt/blob/a12515e90aa6c64776a794e932d97f12e1de3a72/src/domain/aiFormationMovement.ts)
and [intersection test](https://github.com/BMcKernan87/warhammer-vtt/blob/a12515e90aa6c64776a794e932d97f12e1de3a72/src/domain/terrain.ts),
expand each axis by the moving radius. Clip the centre segment to both
closed intervals at 20 pixels per inch. Displacements below 10⁻⁹ pixels
on an axis count as parallel. Square corners can block an otherwise clear
round base. The contact distance is the earliest entry along the route,
including previous legs. Simultaneous entries use model then terrain order.

Combined practice additionally requires each selected opponent’s screen to
be clear under the existing 40K or AoS comparison. Alternative bends use
the same checks and destination. Search by increasing absolute offset,
left before right, and skip ungradable candidates. No terrain grade is
available without valid rectangles or a supported coherent formation.

Two synthetic obstacle-training-ground recordings covered 4,294 40K and
12,342 AoS route pairs. All 49,908 segment verdicts agreed with the pinned
VTT footprint function. This checks the practice geometry only.

## Movement practice and blind retries

[Movement practice](GAME_MAP.md#plan-a-move-with-a-fixed-budget) reads
coach-replay v1 source placements through the visible cutoff only.
Reviewed map observations never move individual source bases. The three
views share the same version, round-base and coherency checks. Changing
the trial never edits the source, adds an attempt or updates a forecast.

- **Budget** is an explicit trial input from 0.5 to 24 inches in half-inch
  increments. Compare unrounded polyline length with the budget, allowing
  0.001 pixel at 20 pixels per inch. A recommendation considers direct
  and 24 symmetric bends per whole-inch destination, keeping the direction
  and every internal formation offset fixed. Prefer the farthest permitted
  stop up to the request, then the shortest route. The comparison must
  also have a gradable second path. No recommendation implies no supported
  candidate in that search.
- **Friendly overlap** follows the VTT
  [ground movement check](https://github.com/BMcKernan87/warhammer-vtt/blob/a12515e90aa6c64776a794e932d97f12e1de3a72/src/domain/legalMovement.ts).
  40K checks each leg endpoint with 0.01 inch tolerance. AoS also tests
  swept overlap with 0.01 pixel tolerance. Disputed boundaries receive no
  grade. Only the selected, revealed units count. No keyword is inferred.
- **Objective reach** checks holding and half-inch advances toward the
  marker from the mean living centre. Include the exact centre stop when
  reachable. A swept terrain contact or board exit ends the search. Keep
  the earliest stop with the largest number of bases in range under the
  existing marker calculation. Ignore other units, control and scoring.
- **Charge exposure** follows the pinned
  [VTT practice comparison](https://github.com/BMcKernan87/warhammer-vtt/blob/a12515e90aa6c64776a794e932d97f12e1de3a72/src/domain/fullArmyCoach.ts).
  Recompute the closest opposing edge gap at both endpoints. Count the
  ordered 2D6 pairs covering the full gap in 40K or reaching within ½ inch
  in AoS, with a 10⁻⁶ inch allowance. Withhold overlapping, engaged or
  disputed positions. This measures the roll only. It cannot decide
  charge eligibility, path legality or the opponent’s preceding actions.

### Saved movement drills

The optional `detours` collection in version 2 coaching history keeps
one private document per saved prompt. Its fingerprint covers the game,
source hash, game and replay revision IDs, map revision, revealed event
ID (including `start`), mover, selected unit IDs, route inputs and optional
240-character reminder. It contains no verdict, guessed answer, grade or
model coordinates. The matching replay and map are separate dependencies.
Retry requires those exact references. Removing a drill keeps only the
opaque ID and deletion time so an older backup cannot reinstate the note.
Erase-all also clears those deletion records. Older history without this
collection loads with no saved drills.

Synthetic checks against the pinned VTT covered 442,368 route and budget
verdicts, 735,384 friendly movement segments, 116,101 marker measurements
and 39,064 closest-pair endpoint gaps across both systems. Agreement on
these checks says nothing about tournament results or coaching impact.

## Guided Games, movement and army practice · December 15, 2026

### Coach replay formats

The Games importer accepts the original `coach-replay` v1 simulation and
the opt-in v2 projection from the VTT spectator. The latter declares
`movementVersion: 1`. Each frame carries one movement row per revealed
unit with its unit ID, source frame, opaque profile reference, base move,
basis and current ground allowance in inches. Normal movement, spent (0)
and a resolved AoS Run are distinct from unknown (null). No rule lookup
by name, future draw, independent reroll or inference from distance moved
fills a missing allowance. Checksum, identifiers, versions, geometry,
movement consistency and references are checked before conversion. The
checksum checks for corruption and does not authenticate the sender.

V2 flags impassable and decorative rectangles. V1 route exercises continue
to assume every footprint blocks. Reimporting the same payload reuses its
revision. The two versions of the same recording share game identity but
keep distinct revisions. Keep earlier backups to reopen their reviews.
No raw match commands, roster files, account data or private notes are
required in the interchange.

### Replay and coaching records

* `game_branch.js` accepts a formation plan alongside legacy alternatives.
  Its v1 trial stores the selected marker, opponent, movement budget, A,
  optional B and an optional opposing route and budget. A route records a
  direction, whole-inch length and halfway bend. The exact game, replay
  revision, map revision, revealed cutoff and adjacent target event must
  match. The inspector validates unit IDs and choices against that frame.
  Old marker plans remain group-level exercises. No plan writes a model
  position, recorded score, result or graded attempt.
* A v2 formation trial can also carry a fallback of up to 180 characters
  with a declared reply and conditional scoring inputs. Reopening restores
  the route controls. Only a fresh commitment on the same trial reveals
  those notes and inputs. Overrides use living model IDs from that frame.
  An excluded contributor counts zero. A missing value remains unknown
  if its contribution matters. Other holdings are fixed assumptions.
  The supported checks are Inescapable Dominion for 40K and Into the Fire
  for AoS. A matching revealed clock can fill timing on request. The
  exercise never imports the next recorded score as an assumption.
* After commitment, the movement comparison can show individual distance
  checks against other revealed enemies and from the responding enemy
  to stationary allies. All pairs use the same frame and checked plan
  endpoints. Occupied space, unsupported bases and an existing engagement
  can withhold a roll. A missing roll does not count as zero exposure.
  These conditional pairings are transient. They supply no joint chance,
  charge legality, target selection or additional enemy movement.
* A sequence plan has its own v1 trial. It pins the two units, routes,
  allowances, marker, selected opponent and system-specific turn order
  and window. It shares the branch store and event checks. The previous
  choice, evaluation and trial endpoints stay out of the backup.
* Guided practice adds an optional session ID, ordinal and scenario ID
  to the existing replay reference on a committed attempt. The guide
  evaluates revealed evidence one step at a time and stops at most three
  times. Simulation pauses span setup, field activity and a later turn
  when available. An optional side preserves a handoff from an army
  exercise. A sparse, ambiguous or conflicting recording is skipped.
  Reviews group exact attempts and retries. A skip creates no
  grade. The skip count is local to that run. A cue and a later self-report
  are separate from the observed action. Restore both the source replay
  with its map and the coaching record to resume on another device.
  Games counts missing source and map pairs once across session reviews
  and saved plans. A newer extraction cannot supply the missing evidence.
* `game_course.js` supplies 16 authored practice decisions and 16
  additional boards across four armies. Attempts retain a versioned
  exercise reference, position family, faction and selected option.
  Alternate facts on a familiar board and retries do not count as new
  positions. Open challenges are excluded from reported drill progress.
  Follow-ups require relevant evidence in the same system and army.
  A missed tabletop cue can prompt a new exercise. Used, No chance and
  Unrated do not grade the exercise or change the recorded game outcome.
  An unavailable pinned replay cannot supply a new exercise. The coach
  uses supported saved-army matches and notes locally. It does not export
  them to a simulation or claim a list's historical performance.
* When offline records are merged, an identical exercise or replay action
  can receive first-attempt credit once. Changed facts and re-extractions
  remain distinct from fresh boards. Open challenges and withdrawals
  follow the latest recorded change on the same commitment. An open
  challenge blocks new recommendations and cue links while preserving
  existing reports. Today and Ledger group progress by system, army and
  skill. Cue use is Used divided by Used plus Missed. No chance and
  Unrated appear separately and never enter that denominator.

### Verification

From the project root with the documented jsdom dependency, run
`node --test tests/js/game_{move,interchange,interchange_v2,guide,checkpoint,sequence,course,course_view}.test.js`
in Bash, then run the complete repository test scripts. All new inputs are
synthetic. An offline build or a local synthetic stage exercises the UI
only. Publishing the full coach still requires the authorized rules bundle,
permitted aggregates and verification of the hosted release label.

## Personalized coaching, phase 2 R1 · December 16, 2026

Phase 2 follows an outside review of Pip ("top 15 improvements"). Plan and bug reproduction: `docs/COACHING_PROGRAM.md`, section "Phase 2".

- **Army focus** (`web/army_focus.js`, `WHArmyFocus`). Today names the army you are training ("Training with"). Switching changes only what Pip trains next: playbooks, battle cards and attempts keep the `{id, v}` they were saved with. Each of the four armies has a default emphasis of three or four skills from its system's curriculum list, stated as Pip's coaching judgment (`DEFAULTS`). Your own choice is stored in `profile.emphasis[armyId]` (`WHRecord.setEmphasis`; `null` restores the default) and travels with backups. `changes(army)` lists units added and removed between the last two versions, counted by line, plus a detachment change. `olderPlans` lists playbooks written for an older version; Today and the playbook list say so. Nothing is rewritten automatically.
- **Skill profile** (`web/skill_profile.js`, `WHSkillProfile`). Per saved army and skill it counts first answers on new positions (`seen` new or unknown), familiar repeats, retries, misses at 75% confidence or more, table cues used and missed, and whether the latest answer used an older rules export. An attempt belongs to an army by its saved army id, or for army exercises by faction. Open challenges, focus drills and legacy rows are left out. Patterns, each shown with its rule: Repeated mistake (two or more wrong answers on different positions among the last five), Overconfident (two or more misses at 75% or more), Improving (a wrong answer, then two right first answers on unseen positions, latest right), Holding up (right first answers on three position types over two days, latest right), Unfamiliar (one or no first answers on new positions). A familiar repeat or retry never counts toward Improving or Holding up. These describe answers, not ability; there is no rating.
- **Today's session**. Default length is now 15 minutes and three decisions (5 and 30 remain). `focus()` picks up to two skills: repeated mistakes, then overconfidence, then emphasised skills that are unfamiliar or not yet holding up. `WHRecord.recommend(game, items, limit, {focus})` places them after table and replay follow-ups and before confident misses, with reason "<pattern> · <skill>. <rule>". "Your evidence" lists skills with a pattern and their counts. Exercises are still built from the army selected as yours in setup; when that list is not a saved version of the army you are training, Today says so and offers to load it.
- **Replays chosen by skill** (`web/game_guide.js`, `courseReplay` in `web/app2.js`). An army exercise or Today's session asks the guided replay for one skill; `WHGameGuide.suggest`/`next` return only pauses in that skill, and the stepper keeps that skill for the session's later pauses. Two pause types were added. Priority (AoS only): once both turns of a round are revealed in rounds 1 to 4, a priority roll comes next; the question asks what is exposed to two enemy turns in a row. Timing: when no command points are recorded, a Movement, Shooting, Charge or Hero phase with a known turn owner asks which decision must come first. Both read only revealed history. `courseReplay` searches every usable replay with your army on one side and prefers a pause you have not answered (same game, source, event and pause type); a seen pause is offered only when nothing else exists and is labelled "Previously seen position". With no pause in the skill, the exercise says so. A test runs all 32 army exercises against synthetic replays: each opens a pause in its own skill or none.

## Tactical decisions, phase 2 R2 · December 16, 2026

- **Counterplay check** (`web/counterplay.js`, WHCounterplay). The same five questions after any committed decision: what the decision is for, their best reply, my weakest assumption, what happens if it fails, and the option that keeps more choices open. It appears under practice feedback (key `attempt:<attemptId>`), on a saved Games-map alternative (`branch:<id>`) and on a saved playbook (`playbook:<id>`). Answers are your own words, saved in the coaching record's `counterplay` map (profile document, merged by update time, at most 300 cards). Pip prefills only what the decision already states (your expected reply, fallback, feasibility note, reason; a playbook's plan, reply, failure plan and unchecked facts) and never grades the answers.
- **Compare side by side** (`web/decision_compare.js`, WHDecisionCompare). With two or more saved alternatives at one Games-map step, a table with one column per option (up to four) and rows Scoring now, Exposure, Charge on you, Flexibility, Screening, Recovery. A cell is marked measured only when the frame has measured marker positions: the named objective's marker gap and reported control, the closest located enemy marker, and the plain 2D6 roll from that marker gap (40K needs the gap; AoS the gap less ½″, the same rule as `game_reply.js`). Markers are not bases: base edges are closer, so the text says "needs at most N" and "at least P%". Flexibility and Recovery show your counterplay answers ("Your note") or "Your judgment"; Screening always points to the measured Enemy screen trial.
- **Overlays** (`web/game_overlays.js`, WHGameOverlays, a trial in Inspect models). One board from the recorded, revealed bases at the step, with toggles: movement reach (straight-line rings at a chosen allowance, terrain ignored), charge odds between your unit and each enemy unit from closest base edges (the same roll applies both ways), a 9″ reserve screen around your models and allies, and 3″ objective range around each 20 mm marker. Line of sight and retreat routes are named as not modelled.

## Competitive preparation, phase 2 R3 · December 16, 2026

- **Prepare for a game** (`web/prep_session.js`, WHPrepSession; button in Opponents and plans). Eight steps: opponent and mission, their plan, up to three key units, which of your units they threaten (with a button to load the practice opponent so Army breakdown can show it), deployment going first and going second, a contingency plus unchecked facts, three practice decisions, and your plan. Saving writes a playbook (`savePlaybook` now also keeps `mission`, `keyUnits` and `threats`) and opens its battle card, which prints MISSION, KEY UNITS and THEY THREATEN when present. The three practice decisions come from the opponent plan's practise skills: one per skill where possible, unseen positions first. An opponent you described yourself has no plan profile, so it gets three decisions across different skills, unseen first (it got none before 2026-12-18). The goals, replies and "punishes" text are Pip's coaching judgment about that kind of army.
- **List lab.** A 40K experiment can start from the Nazdreg question (three or five Meganobz). Any experiment that names Meganobz shows a reference fight on contact (destroy chance and expected damage against five Terminators, and against six Wraiths with a Technomancer) from the tested delivery profiles (`WHDelivery.nazFight`), labelled as a reference and never computed from a pasted loadout. Contact chance stays in the delivery tool. Every experiment shows how many games and practice answers were logged since it started.
- **Kill-or-score exercises** (`web/mission_cases.js`, WHMissionCases, part of Practice → Scoring). Three per system with every number stated in the scene. 40K counts the Command-phase scoring window, so a marker taken now must survive their turn. AoS counts end-of-turn scoring, and one variant assumes they win priority and take two turns in a row. Each system gets one case where the marker is worth more, one where the kill is worth more and one tie. Graded exact; marked `mission: true`.
- **Opponent plans.** Eight per system (`web/portfolio.js`). 40K adds big monsters and synapse (Tyranids), reserves and deep strike (Grey Knights), hit-and-run skirmish (Aeldari) and a few huge models (Imperial Knights). AoS adds monster mash (Sons of Behemat), magic and manifestations (Disciples of Tzeentch), fast melee pressure (Blades of Khorne) and ethereal and reserves (Nighthaunt). Every list line and detachment was checked against the 2026-12-11 rules bundle. Prioritising plans by the real meta would need new list data, which needs Bryan's OK (Listhammer currently disallows Claude).

## Learning and retention, phase 2 R4 · December 16, 2026

- **Postgame review** (`web/postgame.js`, WHPostgame; in Today › After a game, once a game has bookmarks). Pick up to three bookmarked decisions and write what you assumed, what worked, what failed and one lesson (required). Pip offers two exercises in the chosen decisions' skills, unseen positions first. Dice are separated from decisions only where you record the dice (1 to 3 D6), what you needed and what you rolled. Pip then states the exact chance of that roll and one stated rule: a missed roll at two-in-three or better means review the decision on its own terms; under one-in-two means relying on the roll is what to review; in between is a close roll. Saved with `WHRecord.saveGameReview` as `game.review`, so it syncs with the game.
- **Rules changes** (`web/rules_watch.js`, WHRulesWatch; a card in Today). For the focus army's faction, Pip keeps a 32-bit FNV-1a fingerprint of each datasheet named in your saved lists (profiles, weapons, abilities, points, keywords, composition, options) and the faction's export sha from `rules/index.json`. These live in `profile.rulesSeen`. The first visit records a baseline silently. When the export sha changes, the card lists units whose fingerprint changed or that left the export, and the saved armies, playbooks, experiments and unit notes that mention them, until you mark it as checked. It also counts saved answers and playbooks made with an older export, which keep their own bundle date. Nothing is rewritten. It works only from the next export after the baseline.
- **Retention** (`web/retention.js`, WHRetention; in My progress and Today's session). From drill attempts, excluding open challenges and answers without a grade:
  - Positions answered again 7 or more and 30 or more days after the first answer, comparing the first answer with the first answer after the gap.
  - Right answers at each confidence level (50, 75 and 90%).
  - First answers on positions new to you, week by week over six weeks.
  - Up to two revisits that are due. A revisit is due once 7 or 30 days have passed since the first answer and the position has not been answered since that mark. Misses come first, then longer gaps, then the oldest. They are offered in Today's session when the position is still among today's exercises.
  - These figures are counts only, not ratings.

## Usability and reliability, phase 2 R5 · December 16, 2026

- **Activity navigation** (`web/nav_groups.js`, WHNav). The bar leads with five activities:
  - **Today** (`#today`) opens Train with Pip › Today.
  - **My armies** (`#armies`) opens Learn my army.
  - **Prepare** (`#prepare`) opens Opponents and plans.
  - **Practice** (`#practice`) opens Practice decisions.
  - **Review** (`#review`) opens Today at the After a game card.

  The ten research sections sit under **More** with unchanged links, so every old `#` link still works. The bar also shows a version line: the app build from `release.json` and the 40K and AoS rules export dates.
- **Tabletop mode** (`web/tabletop.js`, `#table`). A phone view to use during a game. It shows:
  - one coaching focus, the first emphasised skill of the army you train;
  - a one-tap bookmark on today's game, with a round stepper (1 to 5) and a phase picker. It records only when the bookmark was made, with your focus skill, and opens a follow-up. You write what you did afterwards in Today;
  - a button to start today's game if none is saved;
  - the battle card for today's game: the playbook for the game's army whose opponent matches the game's opponent (the newest playbook for the army you train when there is no game today). When none matches, it says so instead of showing another playbook's card (fixed 2026-12-18);
  - a link to your reminders.
- **One backup file** (`web/full_backup.js`, WHFullBackup; Today › Backup). It holds the coaching record plus this device's replays and map revisions (`pip-replay-v1:*`), saved attackers and targets (`wh-saved-v1`), and reminder settings (`rem40k-v1`, `rem40k-used-v1`). API keys and other local settings are left out. Import merges the record as before, adds local entries this device lacks, and never replaces one that differs: those are counted as conflicts and kept as they are here. Older coaching-record backups still import.
- **Deploys** (`tools/deploy_plan.py`, `tools/smoke.js`, `docs/DEPLOY.md`). A scripted plan carries the private `meta_*` entries, lists changed and removed files, and records the previous commit and version for rollback. A Playwright smoke check runs at 400px and 1280px before each publish.

## Accessibility and phone pass · December 16, 2026

An audit of the activity views (Today, Prepare, Practice, My armies, Review), Games, a started practice decision, the preparation flow and tabletop mode, at 400px and 1280px in light and dark mode, found 115 problems on the deployed page. All are fixed:
- **Contrast.** Light-mode `--brass` (link-style buttons, accents) darkened from #9a6a12 to #86590d (4.17 to 5.37:1 on the page background), `--warn` to #8f5c00 and the mission tag to #1a6d6d. Evidence tags and answer levels now use theme colours, with dark-mode values for the Data and Mission tags; in dark mode they were 2.4 to 3.0:1.
- **Targets.** Link-style buttons, summaries and checkboxes are at least 24px (a checkbox counts its label); on touch screens stand-alone link buttons are 44px and summaries get extra padding.
- **Focus.** Links, summaries, text areas and anything with a tab index get the brass focus outline.
- **Motion.** With reduced motion set, CSS transitions and animations are off and the two smooth scrolls jump instead.
- **Checks.** `tools/a11y.js` repeats the audit on a staged release (step 3 of `docs/DEPLOY.md`); `tests/js/a11y_theme.test.js` checks the theme colours against 4.5:1 on background and panel in both modes and keeps the shared rules in place. No session with a real screen reader was run.

## Fixes from an outside review · December 18, 2026

An outside review (2026-12-17) reported bugs from synthetic tests. Each was reproduced on main (PR 98) and is covered by `tests/js/review_fixes_2026_12_17.test.js`, `listparse.test.js` or `aos_commands.test.js`.

- **Expensive units on import** (`web/listparse.js`). A line of 500 points or more was always taken as an army title or total and dropped without a warning, so a Stompa or a Mega-Gargant disappeared. Such a line is now kept when its name, without a model count or trailing brackets, is exactly a datasheet name. Titles and totals ("Strike Force (2000 points)", "Total (1995 pts)") are still skipped. A 500+ line that only loosely matches a datasheet is still skipped.
- **AoS command odds with no distance** (`web/aos_commands.js`). An empty distance or Move read as 0″, so Counter-charge, Forward to Victory, Redeploy and the run check showed 100%. They now ask for the number. The CP line appears only once a check has numbers (not for an ineligible Power Through), names At the Double or Forward to Victory where that is the command being costed, and says when the cost is more than the round's CP. Counter-charge no longer offers a Forward to Victory re-roll on the same unit, which the page's own rule (each unit can use 1 command per phase) and the replay already forbade.
- **Replay damage totals** (`web/round_ui.js`). "Damage dealt" for a group now includes Power Through mortal damage, not only attacks.
- **Army versions in a merge** (`web/coach_record.js`). When a backup or another device held a different list under the same army and version number, the incoming list was dropped without a word. It is now kept as a new version (marked `mergedFrom`), the incoming record's attempts, games and playbooks that pointed at it move with it, and the import message lists it ("My Necrons v2 → v3"). A version with the same list and detachments is matched by content, so importing the same file again adds nothing. Two devices can end up numbering the same lists differently; each device's own references stay correct.
- **Backups that were not saved** (`web/coach_record.js`, `web/full_backup.js`). An import whose record could not be written to this device's storage, or whose replay and tool entries failed to write, was reported as merged and added. The message now says when nothing outlasts the page (or that it is being saved to your private record when that sync is on) and counts entries that could not be written.
- **Follow-ups closed by another army** (`web/coach_record.js`, `web/practice.js`). A follow-up from a game is closed, or counted as a try, only by practice with the army played in that game, compared by saved army or, for a list that is not saved, by faction.
- **Overdue revisits hidden** (`web/today.js`). Today took the first six due revisits and then kept those in today's exercises, so revisits for other lists could crowd out one that was available. It now filters first, then shows two.

## Matchup context (M5) · December 18, 2026

One game record now carries the matchup, so preparation, the table and the review read the same thing.

- **The link** (`web/coach_record.js`). A game can hold `playbookId`. `saveGame({..., playbookId})` and `linkPlaybook(gameId, playbookId)` set it (`""` clears it). Linking fills an empty opponent and mission from the playbook and, while nothing is recorded on the game yet (no result, goal rating, bookmark or review), takes the playbook's army and version. A playbook for the other game system is refused, and so is one written for a different saved army once the game has started. The link travels with backups and sync like any game field.
- **`matchup(gameId)`** returns the game, its playbook, the army with the pinned version's list, the opponent, the mission and plain notes: no playbook linked, the playbook was deleted, the army is no longer saved, the game used an older version than your latest, or the playbook was written for a different army or version. `openGame(game)` is the planned next game while nothing is recorded on it; `gamesFor(playbookId)` lists the games that used a playbook.
- **Today.** The next-game card shows the army, version and plan, with a "Playbook for this game" picker; the new-game form has a Playbook field. Each game under After a game shows what it was played with.
- **Table view** (`#table`). Shows "This game" (opponent, mission, army and version, and any note) and the linked playbook's battle card. A game without a link falls back to the matching rule from 2026-12-18 (same army, same opponent); a deleted link is reported, not replaced by a guess.
- **Prepare.** A battle card says which game it is linked to, or offers "Use this playbook for it" for the planned next game.
- **Postgame review.** Opens with "Your plan going in": plan, failure plan, endgame task and unchecked facts from the linked playbook, so each decision is compared with the plan.
- Tests: `tests/js/matchup_context.test.js`.

## Practice this matchup (M7) · December 18, 2026

A session of up to six decisions for one planned game (`web/matchup_practice.js`, WHMatchupPractice). Today's next-game card has a "Practice this matchup" button; the session opens below the Today grid.

- **What it reads.** The game's matchup (`WHRecord.matchup`, M5): army and pinned version, opponent, mission and playbook. The decisions themselves are the page's practice cases for the lists loaded in setup.
- **Setup check.** The card says when your side in setup is not this game's army version, or the opponent in setup does not match the game's opponent (the practice opponent's faction when the playbook names one). "Load my army vN" loads the pinned version, not the latest; "Load the practice opponent" loads the portfolio list. An opponent you described yourself has to be loaded in setup by hand.
- **Order, each with its stated reason.** (1) decisions you missed in earlier practice for this game and have not answered right since, on a new position where one exists; (2) open follow-ups from earlier games with the same army; (3) the playbook's practice focus; (4) the opponent plan's practise skills and what it punishes; (5) skill-profile patterns; (6) the army's emphasis; (7) the least practised remaining skills. One skill per decision, unseen positions first. Each decision names an area (deployment, first movement, threat assessment, resource management, scoring, roles, trading, battle-shock); this grouping is Pip's coaching judgment, not a rule.
- **Memory.** Answers opened from the session carry `attempt.matchup = <gameId>`. The next session for that game leads with what you missed. Today's next-game card and the table view show "Practice for this game · K of N answers right. Still to settle: …" (counts only; the latest answer per skill decides what is still to settle).
- **Not included.** The review's list-construction question (whether a different unit would have improved your options) and the opponent's likely reply to each decision are not generated here. The counterplay check (R2) and list experiments (R3) remain the places for those.
- Tests: `tests/js/matchup_practice.test.js`.

## Army history and recoverable copies (M2) · December 18, 2026

- **Version history** (`WHRecord.history(armyId)`; Today › My army › Version history). Every saved version of the army you train, newest first: date saved, line count, detachment, units added and removed since the version before (counted by line), a version kept from a merge (`mergedFrom`), and what was decided with it: games played with it (date, opponent, result), playbooks written for it, and practice answers given with it (right of answered). "Load vN into Army A" loads that version, not the latest. Versions were already never deleted; this makes them visible with their decisions.
- **Copies on this device** (`pip-record-snapshots-v1`; Today › Backup). Pip keeps up to five whole copies of the record (1.5 MB in all at most): one a day when the page starts and the record changed, one before every import, one before an erase, and any you keep by hand. "Restore" merges a copy back in through the normal import, so nothing added since is removed; after an erase it brings the record back, and the next sync writes it to your private record again. If storage fills, the copies are dropped before the record would fail to save. Copies live in this browser only and are not a backup file; "Delete the copies" removes them, and erase does not.
- **Last backup file.** Exporting a backup records the date (`profile.lastExport`, synced with the record). Backup shows it, and suggests exporting one when there is none or it is 14 or more days old.
- **Not changed.** After 600 practice answers per system, older answers still keep only their counts, ids and right/wrong (existing compaction); their written reasons are not kept. A backup file exported before then keeps them.
- Tests: `tests/js/army_history.test.js`.

## Lossless imports (M1) · December 19, 2026

Follows the expensive-unit fix of 2026-12-18 (`web/listparse.js`; tests in `tests/js/listparse.test.js`).

- **Curly apostrophes.** App exports write "General’s Regiment" and "General’s Handbook". Those were not recognised as headers, so the General's Regiment's units lost their regiment and the header lines showed as unmatched. Curly apostrophes and backticks now read as straight ones for headers and names; the original line is kept for display.
- **Bracketed AoS points.** "Kragnos, the End of Empires (580)" now keeps 580 as the listed points (it was read as the name only).
- **Regiment headers.** "Regiment of Renown" (singular) is a header like "Regiments of Renown". General's Regiment, Regiment N, Auxiliary Units and Regiments of Renown set each unit's `regiment` (1, 2, …, "aux", "ror").
- **Loose reads are reported.** A name that matches a datasheet only by one distinctive word (the last fallback) is listed in `match.loose` and shown under the list ("Read by one word only, check these: Bossrokk Boyz (280) → Bossrokk Tower"), in Train with Pip's list warnings, and in Pip's prompt. Under a Regiment of Renown header such a read is refused, so the line is listed as not matched instead of becoming the wrong unit.
- **All unmatched lines are shown** with their count (the list used to stop at eight).
- The page's four example matchups read exactly as before with the compiled rules bundle (checked by hand, not a committed test, because the bundle is not in git). Prompt version pip-tactical-15.


## Command calculations (M3) · December 19, 2026

Tactics → Rule checks → Command checks (`web/aos_commands.js`; tests in `tests/js/aos_commands.test.js` and `tests/js/aos_ui.test.js`). Builds on the 2026-12-17 command checks and the 2026-12-18 empty-distance fix.

- **Who may use it.** Three ticks for the unit: in combat, used a RUN ability this turn (ran or Redeployed), charged this turn. Rally, Redeploy and Counter-charge need a unit not in combat; Counter-charge (and Covering Fire, in `ineligible()`) can't follow a RUN ability; Power Through needs a charge. When a tick rules the command out, the check says why and gives no odds or CP line.
- **Plan this round's CP.** List up to ten commands for one battle round (command, your or their turn, phase, unit). The plan checks: the total against the round's CP (4, +1 underdog, +1 fewer auxiliary units); each command once per army per phase; 1 command per unit per phase; commands used only in the opponent's turn (Magical Intervention, Redeploy, Covering Fire, Counter-charge); and Counter-charge or Covering Fire by a unit that used Redeploy or At the Double earlier in the same turn. Unit names are matched by text (case and spaces ignored); nothing is read from the board, so range, combat and visibility are still the player's call.
- Phases per command are our reading of the summary in this file's "AoS core rules and commands" section (All-out Attack/Defence: shooting or combat; Power Through: end of turn). Not modelled: abilities that give free commands or change CP costs.

## Unit effects and simulation accounting (M4) · December 19, 2026

- **One bearer per enhancement.** A heroic trait, artefact or monstrous trait on "this unit" now applies to the list entry that carries it, not to every unit with the same name. With two Blood Lords where only the second has Bloodfast, the attack calculator offers it only for that one, and Pip's lines say "Bloodfast (Heroic Trait on Blood Lord (2nd))". The calculator passes the attacking and target list entries to `WHMagic.options` (`opts.att`, `opts.tgt`); callers that pass none fall back to the unit name as before. The page's magic cache now also keys on the enhancements and the parsed lists, so a changed enhancement is read again. Tests in `tests/js/aos_enhancements.test.js`.
- **Command damage** in the five-round replay (Power Through) counts in the damage and kills totals (fixed 2026-12-18, "Fixes from an outside review").
- **Partial scores are not compared.** When either replay in a pair has a partial score (*), the totals card no longer prints "N VP for you, M for the opponent"; it says the difference is not shown, as the trial summaries already did. Test in `tests/js/round_ui.test.js`.

## Adaptive learning (M6) · December 19, 2026

- **Fresh replay positions.** A guided replay session (Games, and the Train with Pip handoff `courseReplay`) now opens at a pause you have not answered in that replay, scanning past answered ones (`WHGameGuide.fresh`, `WHGameGuide.answeredIn`); later pauses in the session do the same. Only when every pause for the skill has been answered does it offer one again, marked as seen. The old check compared your saved answers with the pause's own step, but answers are saved against the action after the pause, so it never found them: that is why a familiar starting point kept coming back (the review counted 28 of 28). Tests in `tests/js/game_guide.test.js`.
- **Spaced revisits.** Today's revisits are counted from your last answer to a position: 1 day after a miss, then 7 days after a right answer, 30 after two right in a row, 90 after three or more (`WHRetention.nextRevisit`). A miss resets the ladder. Misses come first, then the most overdue. The Retention table's 7- and 30-day counts are unchanged. Tests in `tests/js/retention.test.js`.
- Follow-ups close only on a right answer to a new position for the same army (2026-12-16 and 2026-12-18 fixes), so completion counts stay as they were.

## Consequence-based comparison (M8) · December 19, 2026

Compare side by side (Games → alternative orders, `web/decision_compare.js`) gains three measured rows, from map markers at the step, for each saved alternative:

- **Charge threats.** Every located enemy unit that could charge the unit's new position from where it stands now, with its 2D6 chance (AoS subtracts the ½″ combat range), the likeliest three named, and the expected number of charges that arrive (the sum of the chances). The existing Charge on you row still shows the nearest one.
- **Objective contest.** Whether the unit ends within 3″ of the named objective at the markers, and which located enemy units are also within 3″ of it.
- **Change from option 1.** The measured differences from the first alternative: objective distance (same objective only), nearest enemy, expected charges, and moving into or out of objective range.
- Not measured: enemy moves before the charge, shooting ranges and line of sight, terrain, bases (marker gaps overstate distance, so a charge is never harder than shown). Those rows stay labelled as your judgment. Tests in `tests/js/decision_compare.test.js`.

## Interactive command decisions (M9) · December 19, 2026

In the five-round AoS replay (Tactics → Plan a battle), a turn where you spent a command now lists **Your command decisions this turn**, each with **Replay without it**. That replays the same seed, map and lists with that command turned down for that turn (`cfg.decline` in `web/round_game.js`; every attempt at it that turn is declined and logged at 0 CP), shows both runs side by side with the two maps, opens at that turn, and states the final VP of each when neither score is partial. The rest of the replay keeps its fixed rules, so the side without the command may spend the CP on another one. The opponent's commands are untouched. Declining is offered only on a single replay, not inside list or order comparisons. Tests in `tests/js/round_aos_commands.test.js` and `tests/js/round_ui.test.js`.

## Real-game learning and list experiments (M10) · December 19, 2026

- **Version history** (Today → your army) now shows, per saved version: first answers on positions new to you (unfamiliar decisions; repeats and retries left out), game results as win-loss-draw, and the lessons from postgame reviews of those games (`WHRecord.history`: `newAnswers`, `newRight`, `results`, `lessons`).
- **List experiments** (Prepare → Opponents and plans) count only games with the same army since the experiment started, with their results and lessons, and, once the experiment's new list is saved as an army version (text compared ignoring spacing), the games played with that version (`WHRecord.experimentRecord`). Fewer than five games: "Too few games to tell whether the change helps." Results are stated as what happened; no claim that a version plays better.
- Tests in `tests/js/real_game_learning.test.js`.

## AoS run reach in the Army breakdown, Rules in play and Rule checks (2026-12-20, N7)

- **Run** (core rules: Move + D6; a unit that ran cannot shoot or charge that turn unless an ability says so): every non-static unit's reach shows Move + 4″ (a D6 of 4 or more, 50%) and Move + 6″ with At the Double (1 CP: the run roll is 6). A unit whose warscroll lets it run and still charge (`traits.runCharge`) also shows Move + 11.5″ run and charge (D6 + 2D6 of 11 or more is 50%, ending within ½″), and its turn-1 charge odds across the deployment gap add "running first" (D6 + 2D6) and "with At the Double" (2D6 after 6″). A unit that can run and shoot (`traits.runShoot`) gets `runShoot` = Move + 4″ + its longest range.
- **Rule checks** (Tactics, AoS): the charge odds take "Run first" (charge only, run D6 then charge, At the Double then charge), and a "Run odds" box gives the chance a run covers N inches past the Move, with and without At the Double.
- **Charge rules (2026-12-22).** A warscroll ability is listed as a "charge rule" only when it helps that side's charge rolls; one that hinders an enemy's charge or counts the dice of the charge roll is not. An unconditional extra die ("add 1 to the number of dice rolled when making charge rolls for this unit, to a maximum of 3") is applied to the turn-1 charge chance as 3D6; seven warscrolls have it, and where it is once per turn for the army the line says so. An extra die behind a declaration or condition is only listed. The "within reach" distances still use 2D6.
- **A caster's own bonus (2026-12-22).** `WHMagic.selfBonus` reads a passive "Add N to casting (chanting) rolls for this unit." and applies it to the spell odds, the attack calculator's weighting and the replay's rolls. Bonuses with a condition, a target, a range or a SUMMON limit are not applied. `(reinforced)` after a warscroll name in a list doubles the unit, like the "Reinforced" bullet.
- **Battle traits that change a charge.** Rules in play names battle traits that let a unit run and still charge (Seraphon's Rays of Chotec) with each unit's turn-1 odds when used, and those that can give STRIKE-FIRST or set a unit up again elsewhere. The page never assumes their conditions are met.
- `WHAoS.tactics.runChance(beyond, double)` and `runChargeChance(distance, dice, mod, double)`; `tests/js/aos_run_reach.test.js` checks them against brute-force dice and the threat lines; `tests/js/aos_ui.test.js` drives the Rule checks.

## One new game, AI-graded (2026-12-20)

`reports/new_games_2026-12-20`: Imperial Agents v Aeldari (Harlequins), graded the same way as the 2026-12-08 games. Development material, not a holdout. The grade found two page gaps, both fixed: an enhancement that grants Deep Strike to other units (Combat Landers) was ignored, so Rules in play, the reserve moves and the secondary table said Army A had no Deep Strike; and a bracket after a non-CHARACTER unit ("Immolator (twin multi-melta)") was read as an enhancement, so the list check reported 5 enhancements. In 40K a bracket on a non-CHARACTER that names no known enhancement is now wargear (`tests/js/enhancement_grants.test.js`).

## AoS army commands with a CP cost in Rules in play (2026-12-20, N8)

Bundles compiled from the 2026-12-20 export mark command abilities (`cost_type` "Command", CP in `cost` on warscroll abilities and `points` on faction rules). Rules in play and Pip's block list, per army, each listed unit's warscroll commands, the battle traits' commands and the chosen battle formation's and, since N11, the heroic traits and artefacts the list gives a unit (read by `WHMagic.enhancementsOf`) that are commands, labelled with their bearer, with CP and phase, and note that they share the round's command points with the core commands. 20 warscroll commands and 26 faction-rule commands carry a cost in that export. `tests/js/aos_army_commands.test.js`.

## Pip prompt version pip-tactical-19 (2026-12-22)

40K turn-1 reach (`web/board.js`) now covers two rules it used to leave out. Found while grading Pip on a World Eaters v White Scars game (`reports/new_games_2026-12-22`).

- **Advance and charge.** Where a unit (or its attached leader) has a rule that lets it charge after advancing, the page also gives the chance of D6 advance plus 2D6 charge. If the rule needs a choice, condition or another unit (the Assault doctrine, Waaagh!, an army-faction clause), the figure says "only with" that rule. Re-rolls and bonuses to advance or charge rolls are not added, and stratagems that grant it are not counted.
- **Detachment Move bonus.** A detachment ability of exactly "Friendly KEYWORDS units have +N" M." (Stormlance's Lightning-fast Strike, the Phaeron's Armoury's Empowered Engines) is added to the Move of units with those keywords in the turn-1 figures. Other pages still show the datasheet Move.

The unit-against-unit figures (`web/unitreview.js`) and passenger options (`web/tactics.js`) were also corrected:

- "When a friendly X unit (excluding Y) is selected to fight or shoot" now limits a rule to X and leaves out Y.
- A stratagem used only in the Fight phase counts only against melee, and one used only in the Shooting phase only against shooting. Feel No Pain "against mortal wounds" (or psychic attacks) no longer counts against ordinary damage.
- A unit's own ability counts in its base figures when its whole text is "Each time a model in this unit makes a [melee/ranged] attack [that targets a KEYWORD unit], EFFECT." and is listed under "applied". Text with any other condition is still left out.
- A unit is offered as a transport passenger only if the transport's capacity line allows it and every unit attached to it. Space used is not counted.
- In lists, "leading 10x Unit (Name enhancement)" puts the enhancement on the led unit, and the list check accepts enhancements whose text says "unit only".

## Pip prompt version pip-tactical-18 (2026-12-22)

The AoS Rules in play and Army breakdown blocks apply an unconditional third charge die, drop false charge rules, and name battle traits that let a unit charge after running or strike first. It also counts a caster's own casting bonus. Found while grading Pip on its first AoS game (`reports/new_games_2026-12-22`).

## Pip prompt version pip-tactical-17 (2026-12-20)

The AoS Rules in play block Pip reads now carries run reach (N7) and army commands with their CP cost (N8), and the replay applies power levels and Severed Connection, so the prompt version moved from pip-tactical-16 to pip-tactical-17. Saved plans record the version they were made with.

## AoS practice decisions from the Magic rules and the replay mechanics (2026-12-20, N12)

Four more AoS families in Practice decisions (`web/practice.js`, two variants each, answers from the dice): **Banish it or kill its summoner?** (Severed Connection, Magic 7.1: the summoner's death removes the manifestation; banishment odds from `WHMagic.banishOdds`), **How many unbinds can they make?** (power level, Magic 4.0: a WIZARD (2) can unbind both of two spells), **Is At the Double worth it?** (the run roll needed against a 3 VP swing and a 1 VP command point) and **How much gets through the ward?** (mortal damage takes ward rolls per point). Skills: Banish, Magic, Commands, Damage. Checked in `tests/js/practice.test.js`.

## AoS example lists re-priced on the 2026-12-20 export (N13)

The two AoS example lists on the page keep their units; their stated totals follow the December points in the 2026-12-20 Wahapedia export: Orruk Warclans (Big Waaagh!) 1,940 → 1,930 (Snatchaboss on Sludgeraker Beast 180 → 170), Soulblight Gravelords (Bacchanal of Blood) 2,000 → 1,910 (Blood Knights 210 → 190 per 5, Vampire Lord on Nightmare Steed 170 → 150, Fell Bats 90 → 100). Worked from the compiled bundles (unit Cost × units of UnitSize), not from the official PDFs.

## AoS claim checks for power levels, runs, command costs and Severed Connection (2026-12-20, N14)

Rules in play's claim checks (`WHAoS.rip.checkClaims`, `movementClaims`) also flag, in Pip's AoS plans: a named WIZARD or PRIEST said to cast, chant or unbind more times than its power level (only when the rules data has power levels); a named unit said to run and then charge or shoot without the warscroll ability that allows it; a core command written with the wrong CP cost ("At the Double (2 CP)"); and a manifestation said to stay after its summoner is destroyed (Severed Connection, Magic 7.1). Negated sentences are skipped. `tests/js/aos_claims_n14.test.js`.

## AoS step-through practice: Magic and Movement skills (2026-12-20, N15)

In replay practice (`web/replay_practice.js`), an AoS decision stopped before the Hero phase now trains **Magic** and one before the Movement phase trains **Movement**, each with its own local tip: casts, chants and unbinds against power levels (each WIZARD within 30″ unbinds up to its power level), which spell matters most, banish or kill the summoner; and whether the unit must charge or shoot after moving (a unit that runs cannot unless its warscroll says so) and when At the Double pays. Both skills appear in the skill list for AoS only. `tests/js/replay_practice_aos.test.js`.


## AoS practice from this matchup's units and curriculum cues (2026-12-20, N16, N17)

Practice decisions (`web/practice.js`) add two AoS cases built from the opponent's listed units when the list profile gives them: **Out of their charge?** uses the fastest enemy unit's Move from the rules data (deployed Move + 6″ and Move + 10″ away; it moves its Move, then charges on 2D6 to within ½″, other rules ignored) and **How much gets past their ward?** uses the best enemy ward (6 and 9 mortal damage, each point warded). Neither appears when no enemy unit has a Move or a ward. The AoS curriculum cues for "Magic and manifestations" and "Movement, commands and timing" (`web/curriculum.js`) now point at power levels, Severed Connection, Drill level 4, At the Double and the run odds in Rule checks. `tests/js/practice.test.js`.

## List creator (2026-12-21)

A new tab, **List creator** (under More, `#lists`; `web/list_creator.js`, `WHListCreator`), builds a list for either game around an uncommon interaction in the army's own rules, aiming for lists that are fun to play and fun to play against. No AI, no tournament results and no player data: it reads the compiled rules files and the unit counts in `unitfreq_<game>.json`.

**Interactions** are found by reading rules text for five stated patterns. Each one shows why it matched and quotes the sentence it came from, and the page asks the player to check the wording, because a text match is not a rules ruling.

- *Rules that name another unit*: a rule names another datasheet ("a friendly Deffkoptas unit") or another datasheet's own ability ("a Monolith's Eternity Gate").
- *Rules for a rare keyword*: a detachment rule, enhancement, stratagem, battle formation, lore, trait or unit rule that works only for a keyword at most four datasheets in the army have (or 8% of them in big armies).
- *Keyword hand-offs*: a rule gives a keyword ("The bearer has the DESTROYER CULT keyword", "pick either the WIZARD (1) or PRIEST (1) keyword") that another rule asks for, given to a unit that lacks it and can take it ("CRYPTEK model only").
- *Leader gifts* (40K): a Leader's "while this model is leading a unit" rule gives the bodyguard an invulnerable save better than its own, Feel No Pain it lacks, or a weapon ability none of its weapons have.
- *Critical-hit engines*: a rule that scores critical hits on 5+ meets weapons whose abilities trigger on critical hits (Sustained Hits, Lethal Hits, Devastating Wounds; AoS Crit). A unit's own rule with no "friendly" or "other" wording counts only for that unit.

Only keywords used for our own units count: "friendly X", "X units from your army", "X model only", "pick a X". Exclusions ("excluding X units", "non-X") and enemy targets ("attacks that target a X unit") are not interactions, and "if your unit has the X keyword" is a condition, not a hand-off. 40K Core and Faction abilities (shared by every unit), fortifications, Regiments of Renown, faction terrain, manifestations and Army of Renown rule tables are not read.

**Uncommon** is measured, not judged: 1 minus the square root of a unit's share of event lists in `unitfreq` (a unit never seen scores 100). A Leader gift also counts the pairing's share of that Leader's attachments. Armies without counts treat every unit as equally common, and the page says so.

**Building.** The seed is the interaction picked, or a weighted random pick from the 30 highest scores. The detachment (40K) or battle formation (AoS) is the seed's own, else the one whose rules touch the seed's units most. Then units are added one at a time, each scored by +1.2 for completing an interaction with units already in the list, + the uncommon score (×0.15 when "Prefer units rarely seen" is off), −0.6 for each copy already taken, +1.5 for the first CHARACTER or HERO, +0.8 while the list has fewer than two Battleline units (AoS: non-HERO units of 10+ models), and a small seeded random term so "Another list" differs. The fun score is that stated heuristic: more interactions, more kinds and less common units. It is not a win-rate forecast.

**Limits the builder keeps.** 40K: points, the copy and enhancement limits of `web/army_rules.js` (the same table Matchup checks; before 2026-12-23 the builder stopped at three enhancements), none on Epic Heroes, enhancement restrictions ("X model only"), a Warlord, and Leaders attached only to units they can lead, one Leader per unit. AoS: up to five regiments, each led by a HERO whose regiment options take its units (3 units, 4 in the general's regiment), checked with the page's own `WHAoSList.assign`; a WARMASTER is the general; one heroic trait and one artefact, never on a UNIQUE hero; a spell, prayer or manifestation lore only when the list has a WIZARD or PRIEST (or an enhancement gives one). Units are taken at their smallest size; 40K lists have no wargear lines, so the page reads its default loadouts. Every built list is read back with the page's own list reader (and for AoS the regiment check), and anything it does not recognise is shown. "Use as Army A/B" puts the list, army and detachment into Matchup.

**Kind to the opponent** (on by default) leaves out interactions and units whose rules match a feel-bad pattern: can't be targeted, −1 to hit against it, denying the opponent's stratagems or commands, and stopping the opponent charging, shooting or fighting. The page names the pattern on each interaction it would leave out.

**Armies of Renown (AoS, added 2026-12-21).** A rule kind in the AoS data that is not a core table and has battle traits plus its own enhancements or lores counts as an Army of Renown (71 across the factions). Spearhead armies (they have "Regiment Abilities") and Path to Glory tables are left out. Its rules are read like the others and scoped to it: a list built under an Army of Renown uses its battle traits, heroic traits, artefacts and lores and none of the faction's own formations or enhancement tables, prints "Army of Renown - X" and picks no lore.

**Army of Renown roster options (AoS, added 2026-12-21).** Which units each Army of Renown allows is not in the rules data. `web/aos_renown.json` is our own summary of the "roster options" boxes on the Wahapedia AoS faction pages, read on 2026-12-21 with Bryan's go-ahead (no rules text kept): for 67 Armies of Renown in 25 factions (73 entries, since some appear in several factions), the units or keyword rules it allows (with "non-X" exclusions, "0-1" or "up to N" limits and "one for each X" limits), the units it must include, the unit that must be (or, if included, must be) the general, units that gain WARMASTER, groups of which only one may be taken, pairs that can't share a regiment, and whether Regiments of Renown, faction terrain or manifestations are barred. Errata shown on those pages are applied. Extra regiment options and general choices are kept as notes, shown but not checked. Units from another army's file (Ironsunz's Tyrant and Gluttons, the Throngankor Alliance's Kharadron units) can't be fielded from one faction's rules, and the check says so. The Swords of Chaos (Slaves to Darkness) is on the faction page but not in our rules data, so it has no entry. Every unit name and keyword in the file was matched against the 2026-12-20 rules bundle. `web/aos_renown.js` (WHRenown) checks a parsed list against an Army of Renown (named in a "Army of Renown - X" line, or Big Waaagh! for Orruk Warclans): units outside the roster, limits, required units, the general, Regiments of Renown and faction terrain. The Matchup list check and the List creator both run it; when an Army of Renown names its general or gives it WARMASTER, the general rule that another WARMASTER must be the general gives way. The creator builds Army of Renown lists from the allowed units only, places the required units first (and makes the named one general), and stops with a reason when a required unit has no points in the data (Grombrindal, for The Duardin Ascendant). The regiment check also now reads "X (required)" regiment options (The Shadow Queen in Morathi-Khaine's regiment, and 6 others): the regiment must have it, and the creator adds it with the hero. On the 2026-12-20 bundle there are 73 Army of Renown entries across the faction files (67 different ones: Legions of Nagash, Big Waaagh! and The Duardin Ascendant appear in several). 61 build around an interaction and pass the roster and regiment checks, 9 have no interaction among their units (they still build as themes, below), and 3 are The Duardin Ascendant.

**Build by, and the tool's own picks (added 2026-12-21).** "Build by" chooses a rules-interaction list (the default; no theme) or a themed list. Theme and Interaction type both start at "Let the tool choose": the tool then picks, from the list's seed, one of the army's themes (each equally likely) and one of the interaction types that has an interaction it may use (kind to the opponent respected; in theme mode, one that touches the theme's units; no Leader gifts in AoS), each type equally likely. The list says what was chosen for it ("Chosen for you: theme Deathwing, interaction type keyword hand-offs"). If a picked type can't make a list, every type is used and the note says "any". "Another list" moves to the next seed, so the picks change. Building around a listed interaction uses no theme and no type filter. `WHListCreator.choose`.

**Themes (added 2026-12-21).** Bryan asked for thematic lists based on the background. The rules data has no background text, so a theme is a group of units the rules themselves tie together: an Army of Renown with roster data; a background keyword (a keyword on at least 2 and under 60% of the army's units that is not a unit type, wargear, rank or the faction's own: DEATHRATTLE, Deathwing, Speed Freeks, Canoptek; the excluded list is `GENERIC` in `web/list_creator.js`); or a named character (UNIQUE / EPIC HERO) with the units it can lead, the units its rules name, the units whose rules name it, and the units of its narrowest background keyword (at least 2 such units). A themed list takes the theme's units first (+2.5 in the fill score), then fills only with units that bring no background keyword the theme's units lack; a named character is placed first and made the general (AoS: no other WARMASTER is added). A keyword or character theme keeps to the faction's own detachments and formations. "Thematic lists" builds one list per theme (up to 30) and shows those where theme units make up at least half the points, most on-theme first; each card and list says what share of the points the theme units are. A theme is the list's starting point, not an interaction, so it adds nothing to the fun score. On the 2026-12-20 bundle: 270 40K themes give 173 lists and 204 AoS themes give 182 lists, and the page's list reader, regiment check and roster check accept all of them. Fixing a list-reader bug found on the way: a unit line whose name holds a detachment's name ("Terminator Assault Squad", detachment "Terminator Assault") was read as the detachment.

**Deep dive (added 2026-12-21).** "Deep dive this army" builds a list for every detachment (40K) or battle formation and Army of Renown (AoS) on its own: up to three lists around the interactions that one's own rules take part in (then one from unit rules), keeping the best by fun score. A detachment whose own rules name no unit or narrow keyword still gets a list from unit rules, and its card says so. Lists with the same units and enhancements are shown once. "Every army" (named "Deep dive every army" until 2026-12-22) does the same for each army (two tries each) and shows each army's best list. Both are sorted by **fun score**: each interaction in the list counts 1 plus how uncommon its units are (0 to 1), and each different kind of interaction adds 0.5. On the 2026-12-20 bundle a deep dive of every army gives 229 40K and 206 AoS lists (71 under Armies of Renown); the page's list reader and regiment check accept all of them except 2 40K lists where the reader counts one unit fewer, which the page reports.

**Reinforced units (AoS).** When an AoS list has points to spare, the creator reinforces units (double size, double cost) until nothing more fits: never a HERO, a UNIQUE unit, a 1-model unit, a rider or a unit whose notes say it cannot be reinforced; units in the interaction first, then units already in a regiment, then the costliest. The list text marks them "◦ Reinforced" and the list reader counts the doubled models. Checked on the 2026-12-20 bundle: lists more than 100 points under the limit fell from 35 to 19 of 376 (average gap 69 to 51 points), every list still passes the regiment check. The list reader also keeps a warscroll name that ends in brackets, such as "Pusgoyle Blightlords (1 model)".

**Attached units (40K).** Each character joins a unit its datasheet lists, the pairing an interaction names first, then a unit with nothing attached, then any unit with room. A unit takes one Leader and one Support (11th edition), or two Leaders where its datasheet says "up to two Leader units" (Kroot Carnivores only at 20 models, and never two of the units its "no more than one" line names); never the same character twice. A Support unit is only a candidate while a unit it can join has no Support yet; one still on its own brings the cheapest unit it can join, or is left out. The list check flags a Support unit on its own and a unit with too many characters. The list text puts every character of a unit in one "Attached unit" block ("Attached as: Leader" or "Support"). Checked on the 2026-12-20 bundle: 469 40K lists, 164 units with two characters, every group read back the same by the list reader, 0 check failures.

**Wargear (40K).** A unit takes an option weapon when a rule in the list names it: its own or its attached characters' abilities, an enhancement on the bearer (reaching only the bearer and the unit it leads), the detachment's rules, or a detachment stratagem whose TARGET line takes the unit (each word of an "or" alternative is one of the unit's keywords or its name; "excluding" keywords rule it out). Only one weapon per option line, since a line's weapons are alternatives, and never a weapon in the default loadout. The list says "Wargear: X" and the result names the rule; how many models can take it is left to the datasheet. Checked on the 2026-12-20 bundle: 105 units in 469 lists. Only names are matched, so a rule for a weapon type ("melta weapons") or a keyword ability is not read.

**Regiments of Renown (AoS).** The "Regiment of Renown" picker (AoS only, "None" by default) adds one regiment, by name or "Let the tool choose" (seeded, any regiment this army may take whose points are at most half the limit, a cap of the creator's own so the army's own regiments carry the list). Its points count; it is in no regiment, never the general, never reinforced and takes no enhancement. With a regiment asked for, Armies of Renown that bar them are skipped unless you picked one, which then says so. The list text names it on one line under "Regiment of Renown", as the app exports do, and the result card gives its points, home faction and ability names. "Regiments of Renown" builds a list with each regiment the army may take (best of 2 seeds each), best fun score first; a regiment's own rules don't add to the score. Checked on the recompiled 2026-12-20 bundle: 708 lists over 27 armies (every regiment row, plus one "Let the tool choose" list per army), all read back by the list reader with the same units, models and points and with no list-check problems.

**Saved lists and layout (2026-12-22).** "Save list" keeps the built list in this browser (localStorage key `wh-lc-saved-v1`, at most 40 for both games, newest first, the same text saved once): army, detachment or formation, title, list text, points, fun score and date. "Saved lists" shows the current game's lists; Open puts the text back with "Use as Army A/B" and Copy (rules changes since the save are not applied, and the card says so), Delete removes it. Nothing is sent anywhere. The four gallery buttons (Deep dive this army, Every army, Thematic lists, Regiments of Renown) sit in one row of links under "Galleries", so a phone shows one main button. `tests/js/list_creator_ui.test.js`.

**Lists from models you own (2026-12-22).** "My models" (in the List creator card) keeps the models you own per army in this browser: localStorage key `wh-collection-v1`, `{v: 1, armies: {"<game>|<army>": {"<unit name>": models}}, at}`, unit names as the rules data spells them; full backups include it. You type or paste one unit per line ("20 Boyz", "Boyz x20", "Boyz (20 models)", "Boyz 20", or a name alone = one unit at its smallest size); a number smaller than the unit's size counts as that many units; a number in brackets alone is read as points, so a pasted army list counts one unit per line. Lines that match no unit with points are listed back, not guessed (`WHListCreator.parseCollection`). With "Only models I own" ticked (it turns on when you save), the builder uses only units you own at least one unit's worth of, takes no more copies than your models allow, reinforces an AoS unit only with another unit's worth left, and in 40K spends spare points on a bigger points row (20 Boyz instead of 10) where you own the models. A list that can't be built says why (no owned unit with points, or no interaction among your units). Regiment of Renown models are not checked against the collection, and the list says so. Galleries and Find a fun opponent ignore the collection. `tests/js/list_creator_owned.test.js`, `tests/js/list_creator_ui.test.js`.

**A fun opponent (2026-12-22).** "Find a fun opponent" builds a list the same way for a random other army of the same game (seeded from the list's seed; up to 6 armies tried), at the same points and with the same "kind to the opponent" and "rarely seen" settings, around one of its own interactions. It shows the opponent's list, fun score and (AoS) regiment check, and "Play these two in Matchup" puts your list in Army A and the opponent in Army B. A new list clears the old opponent. No forecast is made here: Matchup does that. `tests/js/list_creator_ui.test.js`.

**Not modelled.** Wargear by weapon type or weapon ability (rare in the 40K detachment rules, stratagems and enhancements: under 20 phrases in the 2026-12-20 text, so not read), the number of models that take an option, the units inside a Regiment of Renown (the export doesn't list them) and interactions with its rules, Army of Renown regiment-option notes and units from another army's file, background text (themes come from keywords and names only), 40K fortifications and allied units. A rule that creates units (rather than needing them) can still show as "names". Checked on the 2026-12-20 rules bundle: every 40K and AoS army builds lists at 8 seeds that the page's list reader reads in full and, for AoS, that pass the regiment check (Titan Legions has no interactions). `tests/js/list_creator.test.js`, `tests/js/list_creator_ui.test.js`.

## Weekly refresh (2026-12-20): collected, waiting for download

Unattended run. Herald results and lists and one transcript were collected in the built-in browser and are held in
its localStorage. Nothing was downloaded, because no one was there to approve a download, and `data/private/` is not in
the cloud workspace, so `data.json`, `data_aos.json`, the Herald unit-frequency files and the `meta_*` extras are
unchanged. Listhammer was not read (its robots.txt still disallows Claude; see 2026-12-08).

- **Herald results** (`__refresh_20261220_40k`, `__refresh_20261220_aos` on tabletop-herald.com), singles events with
  8+ ranked players finished 13-20 Dec: 40K 12 events (18-20 Dec), 192 players, 249 games; AoS 2 events (19-20 Dec),
  34 players, 51 games. W/L/D agreed for every AoS pairing and for all but two 40K games, where one player shows no
  result for that round (Games Island 4. Weihnachtsevent round 2, XX. Schwerter Klingenkreuzen round 3); the importer's
  checks decide those. Wormshammer 40K XXXVIII has 4 pairings with a player missing from the rankings, which were
  not stored. Miniturnier Finale Season 3 has no round-3 pairings. Left out: FFO Battle (4 players), team and 2 vs 2
  events. 26 40K players and no AoS players show no army.
- **Army lists** (`__refresh_20261220_lists`): 212 40K lists from the 12 events (one dialog in Miniturnier Finale did
  not open) and 37 AoS lists from the 2 events, from the public Lists tab.
- **Worldwide unit counts** (`web/unitfreq_world_40k.json`): GrimSlate archived one new event outside Germany,
  Everwinter 2026 (Danvers, MA, 11-14 Dec, 144 players). Its 6 top lists were added to the counts, which now cover
  117 lists from 12 events and 28 armies (World Eaters is new). Only unit names, army and placing were read.
- **Tabletop Titans** (`__tt_20261220` on youtube.com): one new 11th-edition battle report, World Eaters v White
  Scars (published 19 Dec, 447 transcript segments). Not in the frozen fresh-game set. No new AoS battle reports.
- **Checks:** 55 Python tests and 168 JS test scripts pass, and the staged page passes `tools/smoke.js` at 400px and
  1280px. `tools/a11y.js` fails on 3 target-size findings: the per-unit selects in the 40K table view (Orks example)
  are 23px tall. The page published from fe1169b has the same 3, so this refresh did not cause them; not fixed here.

## Page fixes from the 22 December list (2026-12-22)

- **Analyse matchup no longer locks the page (40K).** On the example lists, building the prompt took about 26 s in one
  block, nearly all of it `WHCalc.toDestroy` on units whose models differ. The chain is the same, but after a few direct
  steps the step is run once from each live state and kept as a sparse table, the group save step works on flat arrays,
  and answers are kept for repeat questions. All 8,270 calculator calls recorded from the example matchup give the
  same results to 2 parts in 10^12 (`steps`, a count nothing reads, can differ by one or two at the cut-off). The rest is
  done in slices with a progress line (`WHArmyBreakdown.warm`). `tests/js/kernel_chain.test.js`.
- **Today survives a game switch.** Switching game on an activity page, or tapping the link you are on, opens it again
  (`WHNav.reopen`). `tests/js/game_switch.test.js`.
- **Backups include List creator saved lists** (`wh-lc-saved-v1`).
- **The Ork example list** drops one Gretchin unit: 1,980 points on the 2026-12-15 export (it was 2,025).
- **Matchup on a phone** (`web/compact.js`). Up to 700px wide, an army whose list has been read closes to one line (source,
  points, groups, number of things to check) with Edit; List composition starts closed; the shortcut captions go. At every
  width the forecast line and Pip's answer now sit above the two lists. The 40K example page went from about 13,100px
  (8,700px with the unit sheets closed) to about 3,700px at 400px wide.
- **Table mode runs a game** (`web/tabletop.js`, `web/score_sheet.js`). Points by round in the system's two columns (40K primary
  and secondary; AoS battleplan and battle tactic), command points for both sides, and the rules, abilities and stratagems
  your saved list can use in the chosen phase and turn (`WHReminders.atTable`, the Reminders readers), with a tick for
  once-per-battle rules kept on that game. Command points are a counter: "both gain 1" (40K Command phase) and "both to 4"
  (AoS round start, underdog +1 by hand) are shortcuts, and spending is not deducted for you. A 40K column over 15 in a round
  is questioned, not corrected.
- **Where you lose points** (Today, both games). Averages your points minus theirs by round and by column over your own score
  sheets, and counts the reasons you tapped. A round counts only when all four boxes are filled; a blank is not a 0. Under five
  games it says so. It states no cause and makes no forecast. Sheets live in the private coaching record and its backups.
- **One list against all eight practice opponents** (Prepare, `web/gauntlet.js`, both games). For each unit, the expected share of
  it that the other side's best two units remove in one activation each (`volleyDamage`, full strength, better of shooting and
  fighting, capped at the unit), averaged by points, in both directions; opponents are listed by the difference, hardest first.
  Range, terrain, mission, stratagems, commands and turn order are left out and the practice lists' points are unchecked, so the
  page says it compares opponents and is not a chance to win. It has not been tested against results.
- **Swaps** on the same measure, for all eight or one opponent. One plain unit at a time (never a character, an attached or
  enhanced unit, or a transport), for a unit of the same army within the spare points. A swap is shown only if the edited text reads
  back as exactly that swap, `listCheck` raises nothing new, and no role held by one unit alone is lost. Upgrades and special
  abilities are not weighed. "Only models I own" uses the List creator's collection when one is saved. `tests/js/gauntlet.test.js`.

## December results and lists added (2026-12-22)

Bryan approved the download of the three collections waiting in the laptop browser (6, 13 and 20 December). They hold results and
public lists only, players as SHA-256 prefixes. The private files stay out of git.

- **Added:** 40K 21 events, 470 games (5,333 games from 146 events, through 20 Dec) and 364 lists (2,911); AoS 7 events, 150
  games (1,556 from 33) and 118 lists (879). Left out: 8 + 5 games against a stand-in player, two 40K events marked `skip` and
  games whose result the importer can't place.
- **How:** the earlier raw events are not in the cloud workspace, so `tools/merge_results.py` adds the new games to the published
  counts, which is exact (`tests/test_merge_results.py` compares it with counting everything): faction, detachment and
  head-to-head win rates and the shrunk logits. The model's coefficients, the skill-adjusted strengths and the walk-forward table
  are not refitted; `meta.model_through` gives their date. `tools/merge_unitfreq.py` adds the unit, attachment and regiment counts;
  gear counts stay as of 29 November, because only the commonest were kept.
- **The forecasts on these games** (`tools/forecast_check.py`: as published on 29 November, nothing refitted, mirrors and armies the
  worldwide data doesn't name left out). Not preregistered, so a check and not an accuracy claim. The page shows it under "Accuracy by model".

  | Decided games | Worldwide forecast (used on the page) | German army model | Brier, worldwide v even guess |
  |---|---|---|---|
  | 40K, 29 Nov to 20 Dec | 187 of 335, 55.8% (50.5 to 61.1) | 164 of 337, 48.7% | 0.520 v 0.530 (difference -0.023 to +0.003) |
  | 40K, since the 9 Dec update | 110 of 211, 52.1% (45.4 to 58.9) | 105 of 213, 49.3% | 0.518 v 0.522 |
  | AoS, 28 Nov to 20 Dec | 56 of 104, 53.8% (44.3 to 63.4) | 41 of 104, 39.4% | 0.512 v 0.519 |

- **Worldwide win rates are still from 29 November** (before both December updates). Listhammer's robots.txt disallows Claude, so
  they were not read again, and the page already says that they predate the update. The winning lists (`meta_40k.json`,
  `meta_aos.json`) are from the same collection and unchanged.
- **AoS regiments of the 2026-12 lists** went through `aosEncode`; 5 of 123 lists could not be read.

## Moves from the board as it stands (2026-12-22)

`web/live_board.js` (WHLive), both games: "Moves from where the game stands" under Move candidates on Matchup, also linked from table mode.
The player taps each group's place on the deployment card, enters models (or a single model's wounds) left, round, score and
whose turn it is. The page then ranks moves for that player: onto a marker, shoot, charge, get out of reach, arrive from reserve.

- **Facts used:** `volleyDamage` for the full group, times the share of models left, over the share of the target left; only ranged
  weapons that reach after a normal move; 2D6 charge odds; Move, plus a D6 to run or advance; Control or OC within 3" of a marker.
- **Order:** a stated points heuristic (`WEIGHTS`), every factor shown. Late in the game being behind raises markers by half,
  being ahead raises keeping units by half. It is not fitted to games and has not been checked against real ones.
- **Not modelled, and said on the page:** groups are single points, terrain only where the player marks it (2026-12-22, "Closing the listed gaps"), no coherency or
  engagement; losses spread evenly over a group's weapons; a wounded single model attacks in full (no damaged profile); no
  abilities, stratagems or commands. Arriving from reserve only checks the distance from enemy groups.
- The position stays in this browser (`wh-live-v1`), one per game, and is not part of the backup. `tests/js/live_board.test.js`.
- **Their reply** (added the same day). "See their best reply" puts a move on the board as if it works (the run or charge gets
  there, the attack does its average) and ranks the other player's moves from there. "Practise a move and their reply" (also linked
  from Practice) deals a made-up, seeded position from the two lists: choose a move, then name the answer, then see all options
  in order of points left after the best answer. One move and one reply, by the same heuristic, so the page calls it a view to
  argue with and adds nothing to the practice record.

## Finishing pass (2026-12-22)

Bryan asked for every feature already on the page to be fully realised. A sweep of both games listed what was half built; this is what changed.

- **Attached units in Pip's plan and the walkthrough** (`web/engagement.js`, `web/calc.js`, `web/sim.js`, `web/app2.js`). An attack on a unit
  with attached characters used to be refused in the plan maths, and attached characters could not fight in the walkthrough. Both now
  use the exact allocation-group kernel, with Precision, a wounded front model and the odds that the bodyguard and the character die.
  Two weapons with the same name (one shooting, one melee) are told apart by the step's phase. On the example lists with generated plans, 869 of
  971 40K attacks resolve directly; the other 102 only need to know whether the step shoots or fights, which the phase supplies.
- **AoS cover** in the plan maths is −1 to hit, not for a target that charged or has FLY.
- **Precision and Epic Challenge in the five-round replay** (`web/battle_exchange.js` `activate`, `epicOdds`; `web/round_game.js`). A group is
  still one wound pool. Precision attacks are sampled first with the CHARACTER models at the front, then the other weapons against what is
  left. A destroyed CHARACTER moves to the front of that group's casualty order and a wounded one keeps its lower wound total, so the pool
  still describes one exact state, and healing cannot revive it. Its weapons, control, abilities and defensive grants leave with it. Fixed
  rules: Precision always goes to a CHARACTER, assumed visible; Epic Challenge (1 CP, with "More core stratagems") is bought when a
  CHARACTER's melee weapons have at least a 1 in 4 chance to destroy the target's. `cfg.precision:false` is the replay before.
  Each frame's unit carries `layout`, the casualty order at that point. Test: `tests/js/precision_replay.test.js`.
- **Advance moves in the 40K replay** follow the AoS run rule: only a group without ranged weapons, when Move + D6 can put it in control
  range of a marker its army does not hold and no enemy is within 12″ after a normal move. No charge or Explosives that turn. Assault weapons and
  charge-after-Advance abilities are not used. `cfg.runs:false` turns it off. Test: `tests/js/round_advance.test.js`.
- **Scouts, Infiltrators and transports in 40K reach** (`WHRulesInPlay.preBattle`, `openingMoves`, `openingReach`), used by the threat
  table, the opening tempo, move candidates and the board facts. Every model needs the ability: a leader without it stops the unit, unless its own text
  grants it when attached to that unit (the page says "on some models only"). Infiltrators start more than 8″ from the enemy zone; Scouts
  moves before round 1 and ends more than 8″ away. A unit stated to start in a transport from the list rides and gets out within 3″ (after
  the carrier moves: shoot only; before: move and charge). Grants chosen before the battle ("select one unit") are not applied. Distances
  are straight lines over open ground from the zone edge; model bases and terrain are not counted.
- **Reach in move candidates**, both games. A round-2 or round-3 kill, a Precision snipe or an AoS spell with a printed range is left
  out when it could not reach its target even if the target came forward, and loses 1 point, with the reason, when it works only if the target
  does. Distances run between the near edges of the zones. Spells are measured before that turn's move. Reserve units and units with a
  missing Move or range are not filtered.
- **Saved items** (`web/saved_items.js`): remove (with Undo) and rename for saved lists, simulations, games, missions, ungraded forecasts and
  replays imported in this browser. A graded forecast cannot be removed, so the record of Pip's calls stays honest. The saved-list pickers now follow the game switch.
- **Markdown fallback** (`web/markdown.js`): Pip's written analysis renders when the two formatting libraries cannot be loaded, as in the offline copy without a connection.
- Gaps left after this pass were closed or explained in the next section.

## Closing the listed gaps (2026-12-22)

- **AoS charge rules in the five-round replay** (`web/round_game.js` `chargeDice`, `chargeOdds`, `chargeMod`; `web/aos_magic.js` clause kind
  `chargeDice`; `web/aos_reserves.js` `arrivalCharge`). Now applied: a third charge dice from the unit's own rule or an aura ("add 1 to the number
  of dice rolled ..., to a maximum of 3"), one fewer (minimum 1) from a spell, a "once per turn (army)" dice for the first unit that
  charges with it, "your charge phase" rules only in that phase; the arrival ability's own bonus on the turn a unit arrives; auras that
  start once their bearer has charged. A charge may start beyond 12″ when the dice could cover it, and Counter-charge is bought at a 21 in
  36 chance or better, whatever the dice. Dice auras count for a unit whose group point is in range when it rolls.
  `cfg.chargeRules:false` is the replay before. Test: `tests/js/round_aos_charges.test.js`.
  Not applied: bonuses from abilities that must be declared or picked (Doombull, Gate Gargants, Ironjawz Waaagh!), delusions, and battle
  traits with a choice.
- **Terrain and sight in "Moves from where the game stands"** (`web/live_ground.js`, WHLiveGround; `web/live_board.js`, version
  live-board-2). Open ground stays the default. The player can use the replay's six practice blocks (not an official layout) or type
  rectangles. A block stops sight completely and is walked round with a ¼″ margin; AoS groups with FLY pass, and in 40K, when the blocks are
  ticked as dense terrain, groups whose every model is INFANTRY, BEASTS, SWARM or MOBILE do. A shooter is tried from where it stands
  and from 16 directions at half and full Move; the page names pairs in range but out of sight. A block that holds a group does not block that
  group's own lines. No heights, windows, partial cover or cover bonus. AoS units with a third charge dice of their own use it here.
  Test: `tests/js/live_ground.test.js`.
- **Sight lines and retreat in Overlays** (`web/game_overlays.js`, recorded VTT positions). Sight: a model counts as clear when one of nine
  sampled lines between two bases crosses no recorded footprint that is not decorative. The recording has no heights, so a line over a
  footprint is reported as "depends on the height", never as blocked. Retreat (AoS core rules summary): the whole formation shifts in a
  straight line, 32 directions in half-inch steps, not through models or footprints, and must end more than 3″ from every enemy base.
  When none is found the page says that models moving separately might still get out. FLY is not read, so a flying unit may have more ways.
  Tests: `tests/js/game_overlays.test.js`.
- **40K falling back and units that cannot move** (Wahapedia 40K core rules page, read once with Bryan's OK, 2026-12-22). Overlays now test a fall-back
  (rule 09.07) as they do an AoS retreat, with a 2″ engagement range: Ordered Retreat round enemy models first, then Desperate Escape
  through them (a hazard roll per model). Whether the unit is battle-shocked is not in the recording, so the page states the limit. Friendly
  models are treated as in the way. Units with Move "-" (38 of 48 AIRCRAFT and 26 of 29 FORTIFICATION datasheets) are listed as unable to intervene. The
  sampled sight lines follow rule 06.01, any part of a model to any part of the other. The page text we could read stops at section 13.02,
  before terrain and visibility (13.07) and the Aircraft section (23).
- **Still open, and said on the page:** whether the 10 AIRCRAFT and 3 FORTIFICATION datasheets that have a Move may charge (section 23 not read); sight over or through terrain (no heights in any of our data); Regiments of Renown show points and abilities but not
  their units (not in the export); worldwide win rates are from 29 November (Listhammer disallows Claude); Trugg's Leystone table.

## Website burndown (2026-12-23)

A 50-item review of the page (build cab8db7). Each item's acceptance test is a committed test. Batch 1 plus items 09, 10 and 29:

- **List reading** (`web/listparse.js`). An unindented "10x Boyz" after a bullet starts a unit when it names another datasheet in full; a wrapped
  weapon line still belongs to the unit above. A line of 500+ points is skipped only when it is a real heading (a title above the first unit, a
  total, the army or detachment name, or 950+ points with no near name); anything else unmatched is reported with the closest datasheet when one
  is clearly closest (edit distance). On 159 real lists three changed, each by reading units it used to drop. A name shared by weapon variants
  ("Aquilon Terminators") is settled by the written gear, else the player is asked and the unit has no weapons in any calculation until then.
- **One table of limits and one price** (`web/army_rules.js`, WHArmyRules), used by the List creator, Matchup, Unit review and What if. Source: Warhammer
  Community, Apr 2026, read again 2026-12-22: Incursion 1,000/2 DP/2 enhancements/2 per unit, Strike Force 2,000/3/4/3, Battleline doubled, an
  Upgrade enhancement on up to three non-Character units counts as one choice. Other points limits, and Dedicated Transports above the normal
  limit, are reported as not checked. A printed 0 is free; a missing price is unknown and named, and the total reads "at least". The datasheet's
  price for further copies and its per-weapon prices are added since 2026-12-23 (see "Website burndown, items 51 to 100").
- **Points limit** is its own field and its own line in built lists ("Points limit: 1000", "Points used: 975").
- **Check both lists** (`web/roster_review.js`) sits above Analyse matchup: unread lines, unsettled weapons, broken limits and pasted values that disagree
  with the setup first, then prices, then checks the page cannot make, then optional attachment advice.
- **Faction history wording.** The percentage is labelled as faction history, after any points gap between the two rosters (over 5% of the limit) or
  unread part. The AoS model names no favourite.

Batch 2 (items 11 to 18):

- **Replaced weapons** (`urLoadout`). A weapon the datasheet's options swap out is taken off the default loadout; on 1,230 real units 236 counts changed.
  With no option text to go on, a written count that adds up with the new weapons is used, else the datasheet count stays.
- **Attack calculator**. Two profiles of one weapon share its uses; a split above the weapon count shows what to lower and no result. Gear, enhancement
  or leader changes refresh the calculator, odds table and AoS planner; the chosen units and counts stay where they still exist.
- **My models**. "(2 models)" is exact. Rows with a bullet or indent under a unit are its models. A bare count below the unit size is asked about. Saving shows
  models lost and lines not read before replacing anything. Deep dive, Thematic lists and Regiments of Renown keep to the models you own. "Deep dive every
  army" does not, and names what each list would still need.
- **Saved lists** keep detachments, leader pairings, notes and the points limit, with their own id; "Update" and "Save as new" are separate. Lists saved before still load.
- **Practice credit** goes to the saved version loaded or picked, then to the one with the same detachments. If two still fit, Today asks and nothing is credited.

Batch 3 (items 19 to 28):

- **Next step** (`web/next_step.js`). The opening screen shows one main action: list issues first, then the newest thing left open (an unanswered practice
  question, a game with no result, a follow-up), then the sample or today's session. Paste, local tools and the optional assistant sit under it.
- **Addresses.** `#predict` is setup, `#prepare` the pairing and practice opponents, `#matchup` the matchup plan. Buttons and tabs set the same address, so reload, Back and a system switch stay put.
- **My armies** has the saved-army and version switcher; it only changes your side and never saves the sample. **Prepare** opens on the two armies on the table.
- **Nazdreg builds** (`web/paired_test.js`). Three against five Meganobz with every supplied-point edit listed, the size change also measured alone (over the limit, for comparison only), and
  six paired games, three with each side first. Saved as a list experiment with a reason to change back.
- **Live board** (`live-board-3`). A group stops at the nearest place within 3" of a marker, not on it. A shot is worked out from the place it is fired from, with the stationary
  alternative and the extra return fire. A landing needs a point more than the gap from every enemy group; bases and spread aren't known, so the page asks for a measurement. Positions, round, turn and score are kept per game (`wh-live-v1.games`, `wh-table-v1`), and the page asks before replacing a setup.
- **Test this trade** (`web/trade_test.js`) opens a suggested answer in the attack calculator with distance, sight and cover. It does not change the forecast.

Batch 4 (items 30 to 39):

- **Practice.** The picker groups decisions by skill and names each by its question and variant. The quick check counts only modules the lists offer (0 of 6, 1 unavailable) and says what
  would unlock the rest. An answer counts for a planned game only while both factions, your saved list and detachments, an opponent list and a known mission match when it is given;
  otherwise it is general practice. A mission the deck doesn't name can't be checked and doesn't block.
- **New means recorded as new.** Only `seen: "new"` counts toward "Holding up", "Independent", progress and closing a follow-up. Answers with no exposure history are counted in their own column.
- **List experiments** use finished games played with the tested list; fixtures, other builds and games dated before the experiment never count. Other lists of the army are shown as context.
- **Game plans.** The playbook is copied onto the game (`game.plan`) at its first result, score, bookmark or review, or when it is edited after the game's day. Later edits show apart. Games without a copy say so.
- **Review** (`web/review_space.js`, `#review`) logs a past game, searches by date, opponent or roster, corrects any game and lists unfinished reviews.
- **Score gaps** average only games with that column recorded for both sides, with the count beside each claim. A 0 counts; a blank doesn't.
- **Why this forecast** (`web/forecast_explain.js`) lists the steps of the model behind the headline and ends on its number. The German army model is a separate comparison.
- **Calibration.** Each band of the German army model sits next to its win rate on unseen games with a 95% range; under 30 games gets no verdict. The AoS 55 to 60% band is overconfident (46% of 134).
  The worldwide forecast has no band counts, so the page makes no calibration claim for it.

Batch 5 (items 40 to 50):

- **Winner forecasts** (`web/forecast_ledger.js`). The result of a game is recorded as A, draw or B on the grade (`outcome`). The pick is the likeliest of the three and the Brier score sums all three (0 to 2),
  so swapping sides changes nothing. Older grades that only say whether a pick was right are left out and counted.
- **Which game grades a forecast.** Only records of the same system and pairing are offered, labelled with event date, mission and revision. Sides are mapped or, in a mirror match, asked for. The grade keeps
  `record` (game, revision, source hash, reversed), and says when another revision exists. The outcome is filled from a record only when its final result is verified, and never replaces one you set.
- **Round scores.** `WHGameStepper.roundScores` gives one row per round: repeats collapse, a missing side stays unknown on its own, and two different totals count for neither side and ask for review.
- **Guess mode.** Next, End, round, phase, slider and decision jumps all pass one check. An unseen move is asked for first; cancel keeps the draft, a skip is never graded.
- **Grading a guess** compares unit ids where the record has them, otherwise whole names (plurals, counts and the record's `aliases` allowed). Squads with one name are listed by map number. A name the
  record leaves unclear is not graded.
- **Replay backups** hold every saved map of the replay, so bookmarks on an undone map open after a restore. Importing reports bookmarks whose map is missing.
- **Trimmed clips.** "Clip starts at" converts the transcript time to clip time for the frame picker and the scanner. A clip that starts after the current step shows nothing.
- **Batch import** previews every file. Names with vs, v or versus are ticked, unclear names are yours to tick, private and duplicate files can't be. Each file ends as new, unchanged, skipped or failed; failures retry alone.
- **Finding a replay.** Filters for system, army, mission and source; revisions of one game share a card. The last move shown is kept per revision on this device (`wh-replay-progress-v1`, in the full backup).
- **Paste dialog.** Tab stays inside, errors and copy messages are announced, and focus returns to the control that opened it, once that control is enabled again.
- **Late loading** (`web/replay_loader.js`). The replay viewer (18 files) loads with the Games tab or a replay, the video tools (7 files) only when a transcript is studied. Records, plan checks and course replays
  still load with the page, because the coaching record needs them to read saved plans. Measured 2026-12-23 in headless Chromium at 400 px, no cache, 10 Mbit/s, 100 ms latency, CPU slowed 4 times, gzip,
  five alternating cold loads each: median time to the first usable drill on `#practice` went from 6.44 s to 6.15 s (151 to 128 scripts, 2,902 to 2,630 KB uncompressed). The saving is small; most of the wait is elsewhere.

## Second burndown build merged (2026-12-23)

The branch `codex/pip-burndown-50-to-1` held its own build of the same 50 items. Its work on items 1 to 18 went on top of ours and is taken over. For items 19 to 50
both builds had a full screen for each item, so ours stays and only what the other handled and ours didn't was added. Nothing is shown twice.

- **List reading.** `Mission:` and `Force disposition:` lines are read. A heading is recognised by its form (a total, limit, army or detachment line), so an expensive mistyped unit is reported whatever it
  costs. A line of 950 points or more, or a `##` heading with points, that resembles no unit is taken as a title. Allies' names count as unit starts. A weapon variant can be chosen beside the list; the choice is written into the line.
- **Prices and limits** (`web/army_rules.js`). A squad size without a price is unknown instead of taking the last price. An enhancement needs one whole-name match. Limits are applied only to 11th edition rules.
- **Shared weapon profiles** (`WHCalc.profileAllowances`). Two profiles of one weapon share its uses in the AoS planner too, as in the 40K attack calculator. Over the limit there is no result.
- **Replaced weapons** (`urLoadout`) are worked out by equipment slot, longest weapon name first, so a rifle swap doesn't also take the heavy rifle.
  A gun that fits in two places takes the one the list hasn't accounted for, a shield counts as a swap, and "1 other Veteran is equipped with" is one model. The branch's version missed swaps in
  the compiled rules, where option items run together ("1 fusion pistol1 neuro disruptor"); that is fixed here.
- **Checked on real lists.** Old and new code read the same 159 lists (2,054 units). Prices and unread lines are identical. Ten lists have a corrected squad size (Eradicators 5 to 3, Decimus Kill Team 23 to 10),
  and the weapon counts that changed were read against their datasheets (Sanctifiers' flamers 7 to 1, Warp Spiders' death spinners 1 to 4). Squad sizes are still misread for a few exports that name each
  special-weapon model on its own line (Kabalite Warriors read as 6).
- **Import.** When a pasted detachment or mission differs from setup, both values are shown at the list with "Use pasted values" and "Keep current settings". Kept settings hold until those header lines
  change, and the pasted header lines are left out of the prompt so it can't contradict setup.
- **Saved lists** have a name you give, "Save as new" and "Update".
- **Collection.** Imports are previewed as changes before they replace anything. An empty collection still limits the builder. "3 units of 5 models" is read.
- **Version you train with** (`profile.activeVersion`). Loading an older version of the army you train switches to it. Today, the table view, new games and experiments follow. Practice patterns still
  use all versions of the army.
- **What clears a miss.** Only a first right answer on a position the record knows was new settles a miss, a follow-up or a replay lesson. History shows answers from before that was recorded as "not known if new".
- **Practice for a game** also needs the same game system, the whole faction name (Space Marines no longer passes for Chaos Space Marines), the practice opponent's own list and detachment, and every line read.
- **Live board.** No reserve landing is offered while an enemy group is not on the map or the marked terrain can't be read. A firing place is never inside a block, and the distance walked to it is the real one (`live-board-4`).
- **Forecast picks** can be a draw when that is likeliest, and the draw chance is shown. `walkforward.favourite_bands` writes each band's average forecast (`mean_pred`); the page shows it once the data is rebuilt.
- **Grading by the assistant** gets the whole record without its title and source, refuses when it doesn't fit instead of cutting it off, and stops if another record is chosen meanwhile.
- **Backups.** A replay backup whose map id already names a different correction here is refused before anything changes.
- **Smaller.** An unfinished question reopens on its side. Review offers "Study this replay". The game's plan shows without a bookmark. The page behind the paste dialog is out of reach of screen readers while it is open.

Left out: its separate trade panel, next-step panel, review page, table board, replay loader and grading menu, which do the same jobs as ours. Prompt version `pip-tactical-24`.

## Website burndown, items 101 to 150 (2026-12-23)

The second list of fixes (`Pip_Website_Burndown_051-150.md`), items 101 to 150. Each acceptance check is a committed test. The tactical prompt keeps its
wording, so the version stays `pip-tactical-24`; what is left out of it is the player's choice (item 139).

- **Table and review, 101 to 110** (`score_sheet.js`, `score_view.js`, `tabletop.js`, `postgame.js`, `review_space.js`, `today.js`; `table_review.test.js`). A command
  point change counts once per window. A bookmark is finished in place, and a score nobody recorded shows as unknown, not 0. Reported rolls are held against the
  dice used. Future games stay out of results, trends use the games in view, and only like amounts of play are compared.
- **Battle reports, 111 to 120** (`captions.js`, `quote_check.js`, `game_join.js`, `game_import.js`, `game_stepper.js`, `full_backup.js`; `battle_reports.test.js`). Impossible
  victory points are refused. Running totals and points earned are told apart. Results stay hidden on every import route. A long report is rejoined into one game. SRT and WebVTT are
  read, and a map quote has to be in the transcript.
- **Map and video, 121 to 130** (`game_map*.js`, `game_frame_*.js`, `game_reviews.js`, `live_board.js`; `map_video.test.js`). Positions carry the event they belong to,
  with a trail for each squad and a history for each objective. The rules data has no base sizes, so a landing is checked for every base only when the player types the size; otherwise the page
  says "Footprint unknown". Where a scan of a video stopped is kept in this browser (`wh-frame-queue-v1`).
- **Forecasts, 131 to 137** (`forecast_ledger.js`, `app2.js`; `forecast_groups.test.js`).
  - A recorded result, a draw included, protects a forecast from removal.
  - The three chances have to add up to 100%, give or take 2 points for rounding, which is said. A correction is kept beside the locked numbers, and counts as made after the game once the result is in.
  - An even split at the top picks nobody. Two forecasts of one battle count once: the last one locked before play, or the first one if none was.
  - The main table holds only forecasts known to be made before play: locked before the start the player gives, or on an earlier day than the record's date. Later and unknown ones are shown apart.
    **Forecasts already in the ledger have no start time, so they move to "Kept apart" until one is given or a dated record settles it.**
  - A grade changes the totals only once it is stored. The comparison can be read by game system and rules date.
- **AI settings, 138 to 140** (`llm.js`, `outgoing.js`; `ai_settings.test.js`). At Claude's limit the page asks before it sends the request to ChatGPT. The other choices are always send and never
  send (`llm-switch`). The assistant that answered is stored with a locked forecast. "See what is sent to the assistant" lists the parts and the exact text, and the player's own notes and unread list lines can be left
  out of every request. Saving, changing and forgetting a key are read back and reported as they are; "for this visit only" stores nothing. A key is taken out of any error message.
- **Navigation and access, 141 to 149** (`next_step.js`, `roster_review.js`, `nav_groups.js`, `live_board.js`, `prep.js`, `index.html`; `access.test.js`, `access_board.test.js`). "Add opponent" opens the empty side.
  Each squad without a price has its own link. A total is marked as updating from the first keystroke, and whoever asked for an older reading waits for the newest one. A group is placed by typing inches, and board edits
  can be undone (kept until the page closes). The phone's More sheet holds the keyboard. A failed faction file is named and fetched again alone. The battle card prints on one Letter or A4 sheet, or says it is too long.
- **Real browser, 150** (`tools/journeys.js`, job `browser` in CI). The four list cases, the keyboard, a saved game and the printed card, in Chromium at 390px and 1280px with made-up data. A second run with a wrong subtotal has to fail.
- **Earlier items built because 150 runs them, 51 to 54** (`listparse.js`). A bullet with a price that names a datasheet is a squad. Two datasheets joined by "and" are split once the player confirms. A count of 0 is flagged and left out.
  "Warboss leading Boyz" with squads of different sizes asks which; the answer is written as "leading the 20 Boyz", which survives reordering, and until then the first squad stands in. A size the list doesn't give is labelled as assumed.
  On the 162 real lists at hand (87 for 40K, 75 for Age of Sigmar) nothing is read differently.

Not tried: a real long report, a real video, a real move from Claude to ChatGPT, and a paper print.

## Website burndown, items 51 to 100 (2026-12-23)

Built by ChatGPT (Codex) on `codex/pip-51-to-100` and merged with items 101 to 150. What each item does is in the table in `docs/ROADMAP.md`. Items 51 to 54
existed on both sides: Codex's version is kept, with ours where it read more. Decided in the merge:

- **Prices for further copies** (`rules_build.unit_points`, `army_rules.js`). The export prices a size twice, under headings such as "YOUR 1ST TO 2ND UNITS COST" and "YOUR 3RD+ UNIT COSTS",
  and prices Agents of the Imperium by the army that takes them. The compiler used to drop those headings. A price row now has `copies` ("1", "1-2", "3+") or `when`, and repeated rows are kept once.
  Each copy is charged its own price, in the list check, the List creator and the Gauntlet's swaps. **Rules compiled before 2026-12-23 lack the headings**: for a unit with two prices the page then asks, unless the list has a price.
  A pasted price always stands. Among pasted squads of one size the cheapest counts as the earliest copy.
- **Per-weapon prices** are added when the list says how many. A written loadout without the paid weapon has none of it. With no loadout, the page says the number is unknown instead of comparing.
- **Leaders.** A leader whose possible squads differ stays unattached until the player picks one. Squads written the same way are interchangeable, so nothing is asked. "leading the 20 Boyz" is still read.
- **Two units on one line.** A price at the end covers both, so the split drops it.
- **Squad sizes in real exports.** Special models on their own lines are counted, which closes the Kabalite Warriors gap. If some model rows have no number, or a name the datasheet lacks, the header's count or the datasheet's size is used.
  An option at "0x" is ignored. A second priced squad of the same datasheet is a second squad. A first line such as "Pyregheists (2000 points)" is a title.
- **Backups** check every section before anything is written, the answers about running scores included.
- **Battle card.** "Facts verified" is a tick on the plan. The printed card shows it, or what is still unchecked.

Compared on 160 real tournament lists: 141 read as before (same units, sizes and total), and the changes in the other 19 are the squad sizes, second squads, titles and further-copy prices above.
Merged as it came, Codex's price step left most units of a 40K list without a price, because the compiled rules had no headings; its tests use made-up units that do.

## The main path, from a list to the table (2026-12-25)

Four breaks found by comparing the page with similar tools on 24 December:

- **At the table** (`tabletop.js` `link`). Today and Prepare have a button to `#table`, which nothing linked to before. A game started there takes the opponent in setup, and a list in setup
  shows its rules when no army is saved. The page's sample is never used for either.
- **Lists are remembered** (`last_setup.js`, `wh-last-setup-v1`). The last matchup is kept in this browser for each game system: both lists, detachments, missions, attachments and which side is yours.
  The untouched sample is not kept. With nothing kept, Army A opens on the army being trained, also when the record arrives later from private storage. Rules-only benchmark setups are not kept.
- **A pasted list sets its army** (`army_detect.js`). Only header lines above the first unit are read, and only an exact army name counts. The change is announced with a way back; going back, or choosing an army by hand,
  stands while those header lines stay the same. A newly set 40K army takes the force disposition its detachment names when the list states none. A list with no army line changes nothing.
- **The Ork sample** states 0 Paired Krumpas, so its price is complete (1,995 points).

Tests: `army_detect.test.js`, `last_setup.test.js`, `main_path.test.js`.

## One menu and a plan in five lines (2026-12-25)

- **One menu** (`nav_groups.js`). Six links lead: Today, My armies, Prepare, Table, Practice and Review. More holds Tactics, List creator, Research and Evidence. Sections that belong together share a row of links under the menu:
  Prepare (Opponents, Lists and analysis, Plan), Table (At the table, Reminders), Review (My games, Game records), Research (Scouting, Factions, Detachments, Units) and Evidence (How accurate, Ledger).
  No section was removed and every old `#` link works. The second row of buttons that repeated the menu is gone; "Improve my list" moved to Prepare.
- **Header.** On a phone the title and the game switch share one line. The build and rules dates are in the footer, and the AI settings sit beside Analyse matchup, where they apply.
  At 400px a section's own content starts about 310 to 400px down the screen; it was about 670px.
- **The plan's first five lines** (`learning.js` `brief`). Deal with first, Protect, Score with, Their best play, Your answer. Units are picked by the page's own measurements only: share of the army's damage against the reference targets, printed control and Move.
  It does not check reach, whether a target can be killed, or special rules, and the page says so. A line with nothing measured is left out. The numbers and arrivals that used to open the plan are folded under it.

Tests: `nav_groups.test.js`, `navigation_movement.test.js`, `plan_brief.test.js`.

## Saved lists on My armies (2026-12-29)

- **My armies** (`learning.js` `savedLists`) names every shared saved list (`lists` collection) of the game on screen, each with a Load button, below the saved-army switcher. Before, only Lists and analysis offered them,
  so My armies looked as if it held one list per faction. Loading fills your side only, through the same `loadSavedList` as the setup picker. It does not save an army; "Save the list on screen as my army" still does.
- The list already on your side reads "On screen". The card follows changes to the collection, is hidden when nothing is saved for the game, and is hidden in rules-only benchmark mode.

Tests: `my_armies_saved_lists.test.js`.

## Paint color triangle (2026-12-30)

- **Paint** (`paint.js`, WHPaint, `#paint`, under More). Pick a main color from twelve, on the wheel or by button, and a triangle marks the two supporting colors: the triadic harmony, four places round the wheel each way.
  The wheel is the traditional red-yellow-blue painter's wheel, so red goes with yellow and blue. Swatches stand for a color family. It is the same for both game systems and uses no army data.
- The last main color is kept in this browser (`wh-paint-main-v1`).
- **Schemes and color facts** (2026-12-30). Besides the triangle, the wheel offers the opposite, split opposite, neighbors, square and, since 2027-01-02, one color (monochromatic), which uses the hue's own shadow, main and highlight paints. Each button shows the art term and a small wheel whose arrows turn to the chosen main color. The scheme is kept in this browser (`wh-paint-scheme-v1`).
  Each color shows its type and mix on the traditional wheel, temperature, CIELAB lightness, opposite, neighbors, a muted tone and five steps from shadow to edge highlight. The steps are screen mixes, and the page says they are not paint recipes.
- **Paint matches** (`PAINTS`, 2026-12-30). Every color names one Citadel Base or Layer paint and one Pro Acryl paint (main range or Signature Series). Swatch values were read from Basecoat Lab's charts of both ranges;
  Citadel names were checked on WarHue's in-production list and Pro Acryl names on Monument Hobbies' store (S35 Ultramarine on retailers' listings). Picks were made by hue first, then overall difference. A paint more than 12 degrees off in CIELAB hue says which way it leans, and a test checks that.
  Each main paint also has a shadow and a highlight from the same brand (`STEPS`), which a test keeps in dark-to-light order. A step more than 25 degrees in hue from its main paint says which way it leans.
  Limits: these are digital values, not painted samples. The Pro Acryl chart reads dark (its Bold Titanium White is #CBCBCB), so its swatches are scaled in linear light until that white is white.
- **Mixes from owned paints** (`paint_mix.js`, WHPaintMix, 2026-12-30). Tapping a paint shows a mix of one to three owned Pro Acryl paints (Base Set, Vince Venturella Signature Set 1) and the closest Citadel Contrast paint over white.
  The blend is the Kubelka-Munk rule on three color channels, ranked by CIEDE2000 with a cost for each extra paint.
  A shelf of any size is searched the same way, except that third paints are tried only on the 40 closest pairs.
  Limits: nothing was checked against painted mixes, and the page says so. Three channels cannot judge mixes of opposites, so colored paints far from the target in hue are left out. The low mixing strength of strong yellows was set by judgment.
  Contrast colors are the official two-tone values (dark where it pools, light on raised areas); the light one is matched. Basecoat Lab lists two Payne's Greys; the lighter one is used, because miniature-paints has the Vince Venturella paint close to it.
  Checked on 2026-12-31 against miniature-paints for the 24 Base Set paints: the median CIEDE2000 gap was 10.7 with the chart as recorded and 5.6 after scaling its white. That remaining gap is wider than the "Should be close" cutoff of 5, so the ratings are worded as expectations.
- **My paints** (`paint_shelf.js`, WHPaintShelf, 2026-12-30). The three sets can be switched on or off (all on at first), and a paint of any brand can be added with a name, a color and a type. "I own this now" on a suggestion adds it in one tap.
  Paints are found by name or number in `paint_catalog.json`, fetched on first use: about 8,500 water-based acrylics from the MIT-licensed miniature-paints list (`tools/build_paint_catalog.py` rebuilds it; the license is in the file).
  Lacquers, enamels, sprays, primers and mediums are left out. Metallics can be owned but are never mixed. Paints the page already had keep their own color. Anything missing can be added by hand. An added contrast-type paint is assumed to pool at a fifth of its brightness.
  The shelf is kept in this browser (`wh-paint-shelf-v1`) and in the signed-in person's private documents (`data/users/<id>/paint-*` and `paintsets`), one document per paint. The newest change wins and removals leave a marker. It is not in the backup file.
- **Paint tools** (2026-12-31), on tabs of the Paint view:
  - **Recipes** (`paint_recipes.js`). A saved mix can be edited, marked worked, too dark, light, dull or bright, and noted. A miss gets one suggested addition from the owned paints (`WHPaintMix.fix`), which moves the estimate the other way.
    A recipe that worked is shown first for any color within 2 CIEDE2000 of its target. Results never change the mixing estimate itself.
  - **Match a photo** (`paint_photo.js`). Averages a small spot in linear light. Tapping something white scales the channels to correct the light. The photo is read in the page and never stored or sent.
  - **What to buy next** (`paint_buy.js`). Scores each unowned paint of a range against 60 wheel colors and shades by how much closer or simpler the best mix gets, counting gains of 3 or more. It carries the limits of the mixing estimate.
  - **Preview** (`paint_figure.js`). Two generic figures drawn for this page. The last colors are kept in this browser (`wh-paint-figure-v1`).
  - **Batches** (`paint_batch.js`). Step counts and drying timers. A timer is stored as its end time; the page cannot alert while closed, and it gives no drying advice beyond the bottle.
  - **Armies** (`paint_armies.js`, `paint_armies_data.js`, 2027-01-01). 270 schemes for the 24 40K and 27 Age of Sigmar factions in the rules bundle, in our own words. Each is tagged "From the lore" (colors published for that group) or "Our idea" (suggested by its lore).
    The lore tag was checked by search on 2027-01-01 for Ork clans, Necron dynasties, hive fleets, septs, leagues, forge worlds, kabals, sororitas orders, knight houses, Stormhosts, cities, sky-ports, enclaves, glades, Bonereaper legions, constellations, Daughters of Khaine sects, Skaven clans and Ironjawz
    (mainly Lexicanum, Warhammer Community and painting guides quoting the army books). The other lore schemes, such as Space Marine chapters, craftworlds, Guard regiments, Chaos legions and each army's box-art look, are long-established liveries that were written without a fresh lookup. Where sources disagree the page says so.
    Swatches are plain examples of a named color, not official paint lists. Khazalite Holds is new (autumn 2026) and now includes the Fyreslayers; its hold schemes are our ideas. No published colors were confirmed for Chaos Knights or Genestealer Cults, so all of theirs are ideas. Endless Spells are not an army and are left out.
  - **Card deck** (`paint_cards.js`, 2027-01-01). Five-color palettes, 100 fantasy, 100 sci-fi and 60 wild, to draw at random (no repeats until the pile is done) or browse. The idea of a deck of palettes with art and paint matches follows Ninjon's Deck of Many Colors, but the palettes, names and scenes here are our own and nothing was copied from it.
    Each card shows hex codes, how to get each color from owned paints, and the closest bottle of a chosen maker, taken from that maker's main brush-on line without fluorescents. A test keeps the five colors apart and with a wide light to dark range, and keeps any two cards from being near copies. Picking a color shows every card that has it. Where it is not the main color it trades places with the main color, and the page says so; a checkbox keeps only cards designed around it. "Try on green-skinned brute" puts the main color on the armor and keeps the skin green, for orks and orruks.
    Forty of the regular cards, 20 in each deck, were recolored on 2027-01-02 to have at least three strong colors and no near-black, because most of the others share a dark, pale and bright recipe. A test keeps at least 20 such cards in each deck. Names and numbers did not change.
    Wild cards each break one named rule (loud neighbors, dark accent, nothing quiet, one family), and a test checks that the colors really do. Every card says how its accent relates to its main color, worked out from the page's own twelve-color wheel. "Add a twist" draws a painting challenge; five of the 24 move the colors to new jobs, and the mixes, matches and figure follow. New cards go at the end of their deck, because kept cards are stored by number. The palettes were not tested on painted models, and the page says so. Kept cards are stored with the recipes.
  Recipes and batches (`paint_log.js`) are kept in this browser (`wh-paint-log-v1`) and in the signed-in person's private documents (`paintlog-*`), with the same merge rule as the shelf. They are not in the backup file.

Tests: `paint.test.js`, `paint_tools.test.js`, `paint_armies.test.js`, `paint_cards.test.js`, `nav_groups.test.js`.
