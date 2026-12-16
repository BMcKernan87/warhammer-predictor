# Personal coaching program: plan, R0 receipt and R1 proposal

Source: an external project plan written 13 December 2026 (33 pages, 56 tickets, releases R0 to R6) against commit `466cc54`. The full plan, its PDF and the original backlog are kept privately in the project files (`coaching-plan/`). The backlog is copied here as `coaching_backlog_2026-12-13.csv`, with a `status` column that this file keeps current.

The plan's goal stands: turn Pip into a personal coaching loop for four armies (40K Necrons and Orks, AoS Orruk Warclans and Soulblight Gravelords). Decide before advice, explain the plan, change a fact, take one cue to the table, review the game, and revisit the skill later. Nothing in this file is a claim that players improve. That needs the preregistered checks in ROADMAP "Scientific guardrails".

## Where the plan does not match this project

| Plan item | What is true here | Adjustment |
| --- | --- | --- |
| "No canonical deployment URL" (WC-001) | The live site is the Coach artifact on claude.ai. Its `release.json` names the source commit and file hashes. | Receipt below. |
| IndexedDB store plus an export/import handoff between desktop and phone (WC-010, WC-011) | The artifact runtime already has a database with per-person documents under `data/users/<id>/`. They are private to the signed-in person and follow them between phone and desktop. | Use per-person documents as the primary store. Keep `localStorage` for the standalone local build, and keep a JSON export/import as the backup. A separate sync service is not needed. |
| Hosted AI service with server-side keys (WC-053) | The artifact asks Claude through the runtime. The local build keeps keys in the browser only (docs/LOCAL.md). | Drop the hosted service. |
| Public release, hosting choices, licensing, accounts | The site is for one person only. | Out of scope. |
| An independent qualified tactical reviewer for every graded key (WC-026, WC-051) | There is no second reviewer. | Arithmetic and rules facts are pinned by tests. Tactical answers are labelled as Pip's judgment, the player can mark agree or disagree, and no skill level is claimed from them. |
| "Saved rosters" for all four armies (WC-002) | The page's saved-list store holds two lists, both dated 29 November 2026 with no detachment: Necrons (15 units) and Orks (21 units). No Orruk or Soulblight list is saved. The AoS lists on the page are examples. | The player supplies the current four lists in R1. |
| Release estimates in focused days | Planning ranges only. | Not used for scheduling. Each release is proposed and approved separately. |
| VTT and reminders "projects" | Reminders is part of this page. No VTT exists in this repository. | VTT links are out of scope. |

## R0 receipt (14 December 2026)

Checked on `main` at `0ef2f7c` with Python 3.13 and Node 22.

| Ticket | Result | Evidence |
| --- | --- | --- |
| WC-001 deployed baseline | Live version `1797206956-d2de` of the Coach artifact is `main` at `0ef2f7c`. All 135 manifest entries that come from git match `main` byte for byte. The live artifact also holds one stray file, `tools/build_timings.py`, outside the manifest. | Live `release.json` and `list_files` compared with the checkout. |
| WC-007 reproducible release | `stage_web.py` with the 12 December rules zip reproduces every source and rules file of the live manifest. Only the five private `meta_*` aggregates differ, because they come from `--extras`. Rollback is to stage an earlier commit and republish it. | Staged-manifest comparison. |
| WC-003 rules context | The release pins export dates (40K 2026-12-11, AoS 2026-11-22) and a snapshot hash per system. Practice records do not yet store which bundle they were answered under. | `release.json`; `web/practice.js` record fields. R1 adds the bundle to each attempt. |
| WC-005 both system journeys | Learn, Prepare, Improve and Practice open and render in 40K and AoS, at 400px and 1280px, with no horizontal overflow and no script errors on the staged build. Console errors were only missing private aggregates and a blocked font CDN in the test container. | Playwright smoke run on the staged build. |
| WC-002 four rosters | Open. Only two of four lists are saved, and those predate the December changes. | See above. |
| WC-004 capability coverage | Partly met. ROADMAP lists the limits of each tool in prose tables. There is no machine-readable register yet. | ROADMAP sections from 12 December. |
| WC-006 golden cases | Partly met. 50 Python and 80 JS test scripts pass. Real-profile checks exist for the Necron and Ork list numbers (PR #50). None yet exist for Orruk or Soulblight profiles. | Test run on `0ef2f7c`. |

Known limits the plan relies on, confirmed in code: practice history keeps the last 120 attempts per system in `localStorage` (`pip-practice-v1-<game>`) on one device; AoS replays use a fixed priority order; replay groups are points on the board.

## R1: durable coaching loop

Approved and built 14 December 2026. Details are in DATA.md, under "Coaching record and Today". Scope:

1. **My armies.** Save the four current lists as the active armies, each with stable army and unit ids that survive reordering and renaming. Example lists stay marked as examples.
2. **Learner record.** Move practice history into the per-person store, keep a permanent record of which positions have been seen, and store the rules bundle with each attempt. Migrate existing `localStorage` history, marked as older practice.
3. **Backup.** Export all records to a JSON file and import them back without overwriting newer entries.
4. **Today.** One screen with the active army, an optional next game, and one recommended exercise for 5, 15 or 30 minutes, with the reason it was chosen (a recent miss, a confident miss, or a revisit that is due).
5. **Game goal and bookmark.** Set one goal before a game. Afterwards, save one decision as a practice position that comes back as a follow-up exercise.
6. **Progress.** Counts by system and skill with denominators, separating first attempts, retries and attempts with a hint. No rating.
7. **First exercises.** One Necron or Ork decision and one Orruk or Soulblight decision, each with a later variant that changes a real fact.

Not in R1: the curriculum and army books (R2), new spatial engine work (R4), tactical review workflow (R3).

R1 notes: bookmarks have no photo field yet. There are no separate assessment forms yet (WC-014); the record already tracks which position types have been seen, which those forms will need. The Orruk Warclans and Soulblight lists still have to be saved as "my army".

## R2: personal curricula

Built 14 December 2026, after the go-ahead to continue the plan. It adds the course and evidence states, the quick check, the glossary, an army book in Learn my army with notes per unit, and ten new practice families, giving 12 per system. See DATA.md, under "Course, quick check, army books and new practice families". Limits: no second reviewer, so tactical framing is labelled as Pip's judgment. AoS priority is still a fixed order in the replays, which is R3 work (WC-028).

## R3: trustworthy scenarios and branches

Built 14 December 2026, after the go-ahead to start R3. See DATA.md, under "Scenario contract, grades, challenges and priority branches".

- Scenario contract (WC-025, WC-032): `web/scenario_contract.js` checks every practice case before it is offered. Checks cover ids, text lengths, 2 to 6 distinct choices, the answer, accepted answers, the grade, the source, and the information boundary (no answer words, no explanation in the position). A failing case is dropped. A test runs every case for the four armies, all 40K mission pairings and all AoS battleplans and expects no drops.
- Grades (WC-027): each case carries exact, conditional or judgment, set per skill and shown in feedback.
- Accepted answers and challenges (WC-026): a case can accept more than one choice. The first one is an AoS priority counterexample where both plans net the same. "Challenge this feedback" saves a reason and a note on the attempt. While a challenge is open, that answer is left out of progress, course evidence, the quick check and recommendations. Withdrawing the challenge puts it back.
- AoS priority branches (WC-028): the five-round replay takes who goes first in rounds 2 to 5 and labels the second turn of a double turn. If the rounds are left unset, the old fixed order is kept. It does not roll priority.
- Timing lessons (WC-029, WC-030): Fights First order (40K, from the core rules summary on the page) and turns in a row after priority (AoS). Each has a changed fact that flips the answer.
- Critique grounding (WC-031): an optional review is rejected if it uses a number that the submitted decision does not contain. The quote checks were already in place.
- Not done: knowledge-cutoff and capability fields on cases, propagating unknown states into grades, and deeper AoS magic, prayer and manifestation interactions.

## R4: board practice and game step-through

Built 14 December 2026, after Bryan's go-ahead ("Begin"). Bryan also asked to be able to load a transcript and step through every move, so that was added to R4. See DATA.md, under "Measuring lessons, move step-through and plan first".

- Step through the moves (Bryan's request; WC-039): every game record in the Games tab has a "Step through the moves" button. It shows one move at a time with buttons and arrow keys. Scores and destroyed units count only rounds that are finished, and the result appears only at the last move. An optional guess mode hides each move until you pick the unit you expect to act. Transcripts give no positions, so this is a move list, not a map. The extractor prompt now asks for one event per unit action (30 to 150 events).
- Measuring lessons (WC-033 to WC-037): `web/board_lessons.js` adds four exact boards per system. They cover reach around a wall, whether a screen holds, charge contact from closest base edges, and which casualties keep a marker. Each has a changed fact that flips the answer. The page measures every verdict on a 0.1″ route grid, and a test checks that each verdict holds by a margin larger than the grid error.
- Plan first (WC-039): the five-round replay can ask for your selected group's move before each of your turns. It then shows the automatic move beside yours and can test your plan with the same dice.
- Not done: deployment zones and coherency on the boards, which models fight, equipment per model, stable replay ids and saved checkpoints (WC-038), and dragging models on a board.


## R5: matchups, playbooks and list experiments

Built 14 December 2026, after Bryan's go-ahead ("Go for R5"). Train with Pip has a new mode, "Opponents and plans". See DATA.md, under "Opponents, playbooks, battle cards and list experiments".

- Opponent portfolio (WC-041): four opposing plans per system, each with its goals, its usual replies and what it punishes. Every unit name is checked against the rules bundle. "Load as the opponent" puts the example list into the matchup page. The lists are examples of a plan; they are not claimed to be strong.
- Playbooks (WC-045): you write the plan first, then Pip asks for the branches: the opening, the enemy reply and what makes you change course, both going first and going second, plus a sign the plan is failing and the endgame job. Pip shows what is missing but does not write the plan for you.
- Battle cards (WC-048, WC-047): a compact card per playbook, with versions, a 60-second brief timer, Save as text and Print. Practice can run on a 60 or 90 second clock, and the time taken is saved with the attempt.
- List experiments (WC-042): hypothesis, before and after lists, what changed (lines outside the change are flagged), fixed context, observations marked supports/against/unclear, and a reversal criterion. Stored in the private record and its backup.
- Transcript import: the Games tab takes several files at once and skips held-out evaluation games, duplicate copies, War Room re-runs and short files.
- Not done: Bryan's own experiments (WC-043), the benefit and resource audit (WC-044), and knowledge cutoffs for battle-report studies (WC-046).

## Phase 2: the "top 15 improvements" review (16 December 2026)

An outside review of Pip (pasted by Bryan on 16 December 2026) proposed 15 improvements in five releases: R1 personalized coaching (adaptive coaching, armies at the centre, replay coaching), R2 tactical decisions (counterplay, alternatives, threat overlays), R3 competitive preparation (matchup prep, list lab, missions, more opponents), R4 learning and retention (postgame review, rules-change awareness, retention), R5 usability and reliability (navigation and tabletop mode, versioning, backups, deploys). Phase 2 succeeds this program's unstarted R6: WC-049, WC-050 and WC-052 move to phase 2 R4; WC-040, WC-054 and WC-055 to phase 2 R5; WC-038 to phase 2 R1. WC-053 (hosted AI) and WC-051's independent reviewer stay dropped. Public hosting is out of scope.

Bugs reported by the review, all reproduced on main 226c26e and fixed in PR 82: army exercises opened a guided replay for another skill (the skill was never passed to the replay), a saved Necrons battle card showed the Orks army after switching (cards used the selected army), and a wrong answer closed a game follow-up.

Changes to the review's proposals: skill states are evidence patterns with their rules shown, not "weak/strong" ratings, and claims of improvement still need a preregistered holdout.

R1 status: built 16 December 2026. Army focus, emphasis, the skill profile and Today's session (PR 83), and replays chosen by skill with Priority and Timing pauses (DATA.md, "Personalized coaching, phase 2 R1"). How often a replay is available depends on which VTT replays are imported; transcript-only games have no positions and supply no pauses.

R2 status: built 16 December 2026 (Bryan: "Complete r2-5"). Counterplay check, side-by-side comparison and board overlays (DATA.md, "Tactical decisions, phase 2 R2"). WC-033 to WC-037 and WC-039 gain the overlay board and the comparison table; shooting lines of sight and retreat routes stay flagged as not modelled.

R3 status: built 16 December 2026. Prepare for a game, the list lab, kill-or-score exercises and eight opponent plans per system (DATA.md, "Competitive preparation, phase 2 R3"). WC-041 grows to eight plans. WC-043 (the Nazdreg experiment) now has a template and reference fight; Bryan still writes and saves it from his own lists. WC-044 and WC-045 gain the guided session.

R4 status: built 16 December 2026. Postgame review (WC-049), rules-change awareness (WC-052, from the next export after a baseline) and retention (WC-050) (DATA.md, "Learning and retention, phase 2 R4"). No claim that practice improves play; that would need a preregistered check.

R5 status: built 16 December 2026. Activity navigation and tabletop mode (WC-040, WC-054 partly: touch targets of at least 44px in tabletop mode, no full accessibility audit yet), the version line, one backup file and the deploy plan with rollback and a smoke check (WC-055). Public hosting stays out of scope.

Accessibility pass: 16 December 2026 (WC-054). An audit of Today, Prepare, Practice, Games and tabletop mode at 400px and 1280px, in light and dark mode, found 115 problems: link-style buttons under AA contrast in light mode, dark-mode tags and answer levels in fixed light colours, controls and summaries under 24px tall, and no focus outline on links, summaries and text areas. All are fixed; `tools/a11y.js` repeats the audit before each deploy, and `tests/js/a11y_theme.test.js` keeps the theme colours at 4.5:1. Screen-reader testing with a real reader is not done.
