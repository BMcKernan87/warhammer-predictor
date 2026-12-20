# One new game, AI-graded (2026-12-20)

**Development material, not a holdout.** Bryan added this game after the fact and it was not preregistered. Claude graded it. One game says nothing about accuracy (ROADMAP "Scientific guardrails"). It was the only new battle report in the local transcript folder; no new Age of Sigmar game was available.

**Method.** Same as [new_games_2026-12-08](../new_games_2026-12-08/README.md): a pre-game packet from text before round 1 only (armies, lists, detachments, force dispositions, deployment card, first turn; no deployment or reserves), the page's exact coach prompt from `main` dfcc6fc via `tools/prompt_capture.js` with the 2026-12-15 rules bundle, one fresh session for the answer, and a separate fresh grader with the full transcript. Transcript, packet, prompt, answer and grade stay private. The auto-captions were partial (recognition skipped part of round 3), but the result was clear.

| | Game N3 |
|---|---|
| Format | 2,000-pt competitive coaching report, Crucible of Battle B |
| Armies (A v B) | Imperial Agents (Imperialis Fleet + Veiled Blade Elimination Force) v Aeldari (Serpent's Brood + Twilight Flickers, Harlequins) |
| Force dispositions | Reconnaissance v Purge the Foe |

## Results (1 game)

| Measure | Result | 2026-12-08, 2 games | 2026-12-07 baseline, 18 games |
|---|---|---|---|
| Winner, Pip forecast | 0.51 for A; A won (called in round 4, B nearly tabled) | 1 right, 1 no-pick | 9 of 18 |
| Winner, data forecast | 0.49 for A (wrong side) | 1 of 2 | 10 of 18 |
| Graded predictions | 3 of 5 resolved hit, 1 unresolved | 5 of 12 | 53 of 101 |
| Decisive factors (6) | 3 anticipated, 3 partly, 0 missed | 3 / 7 / 1 | 36 / 49 / 15 |
| Moves (10 decisions) | first option 3, among listed options 10 | 8 / 17 of 20 | 44% / 87% |
| Rules errors | 0 | 0 | 5 |
| List errors | 0 | 0 | 10 |
| Usefulness (1-5) | 4 | 3 and 3 | 3.28 |

## What the grader flagged

- **Forecast at a coin flip again** (0.51) in a lopsided game.
- Right: torrent flamers ignore the Harlequins' Stealth; Subductors punish the Scorpions' charges; Chimeras protect the Agents; Army B commits its big Troupe to consecrate the centre in round 2. Army A's real plan closely followed Pip's deployment and round-2 advice.
- Wrong: Pip expected round-1 kills by A and a Falcon in Deep Strike (neither happened), and overrated how much A's contesting would slow B's Consecrate scoring.

## Page gaps found and fixed in this PR

1. **Enhancement-granted Deep Strike.** Combat Landers ("select up to three VOIDFARERS units ... gain the Deep Strike ability") was ignored, so the prompt said "Imperial Agents Deep Strike: none" and "Nothing in this list has Deep Strike". Pip spotted the contradiction from the enhancement text. The list reader now records such grants; Rules in play, the army breakdown and the move candidates count a unit when every model has the keyword, and mark a unit with a non-qualifying leader as unverified.
2. **Bracketed wargear read as an enhancement.** "Immolator (twin multi-melta)" became an enhancement, so the list check reported 5 enhancements and two "isn't a Character" issues. In 40K a bracket on a non-CHARACTER that names no known enhancement is now wargear.

Both are covered by `tests/js/enhancement_grants.test.js`. Re-capturing the same packet after the fix: the list check for A has no issues, two reserve candidates (Deep Strike) appear, and Behind Enemy Lines lists A's Deep Strike units.
