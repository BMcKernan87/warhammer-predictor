# Two new games, AI-graded (2026-12-08)

**Development material, not a holdout.** These games were picked by Bryan after the fact and were not preregistered. Claude graded both. Nothing here supports an accuracy claim (ROADMAP "Scientific guardrails"). Seven other transcripts added the same day were already in the 2026-12-07 fresh set and were not re-run.

**Method.** Same as [fresh_validation_2026-12-07](../fresh_validation_2026-12-07/README.md): a pre-game packet from text before round 1 only (armies, lists, detachments, force dispositions, deployment card, first turn; no deployment or reserves), the page's exact coach prompt from `main` 3bfc63b via `tools/prompt_capture.js` with the 2026-11-23 rules bundle, one fresh session per answer, and a separate fresh grader per game with the full transcript. Transcripts, packets, prompts, answers and grades stay private.

| | Game N1 | Game N2 |
|---|---|---|
| Format | 2,000-pt competitive, condensed coaching report | 2,000-pt live game, themed vehicle-heavy lists |
| Armies (A v B) | Adeptus Mechanicus v Orks | Chaos Space Marines v Aeldari |

## Results (2 games)

| Measure | Result | 2026-12-07 baseline, 18 games |
|---|---|---|
| Winner, Pip forecast | 0.50 and 0.49 for A; B won both (one no-pick, one right) | 9 of 18 |
| Winner, data forecast | 0.49 and 0.48 for A (1 of 2 right) | 10 of 18 |
| Graded predictions | 5 of 12 hit (6.0 expected) | 53 of 101 |
| Decisive factors (11) | 3 anticipated, 7 partly, 1 missed | 36 / 49 / 15 |
| Moves (20 decisions) | first option 8 (40%), among listed options 17 (85%) | 44% / 87% |
| Rules errors | 0 | 5 |
| List errors | 0 | 10 |
| Usefulness (1-5) | 3 and 3 | 3.28 |

Two games say nothing about accuracy; the numbers are only in line with the baseline.

## What the graders flagged

- **Mission data gap.** `web/missions_40k.json` scores the *Vanguard Operation* primary (Priority Assets against Reconnaissance) but does not say what the action is. Pip said so and did not plan around it, so it gave little help on the Chaos side's real problem (trading shooting for actions).
- **Garbled unit names.** One Ork character's name was unreadable in the captions and stayed unmatched; play showed it was a key unit, and Pip had no plan for it.
- **Forecasts sit at a coin flip** (0.49-0.50), as in every earlier run.
- Pip under-rated a turn-1 infiltrator charge in N1 and missed both reserve plans in N2 (it was not told reserves, by design).
