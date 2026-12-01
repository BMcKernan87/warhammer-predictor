# Blind validation on Tabletop Titans and Art of War games (2026-11-30)

25 games the page had never seen: 22 Tabletop Titans 40K 11th-edition battle reports (13 Jun to 28 Nov 2026; three short-form) and three Art of War reports between top players. None appears in the page's playbooks or reference examples. Transcripts, lists, prompts, analyses and grades stay in `data/private/tt_validation/` (git-ignored); this folder holds only the aggregate (`summary.json`).

**Method.** For each game, an extractor wrote a pre-game packet (armies, lists, missions, layout, first turn) and a separate outcome label. For 15 games the players' posted lists replaced the caption-based ones. The local harness captured the page's exact coach prompt, a fresh model session that saw only that prompt wrote Pip's analysis, and a separate grader scored it against the transcript.

**Results.**

| | Data forecast | Pip (list-adjusted) |
|---|---|---|
| Winners picked (23 decided) | 13 | 14 |
| Brier (0.25 = coin flip) | 0.245 | 0.245 |

- Graded predictions: 79 of 143 came true, against 73 expected; Brier 0.251.
- Decisive factors: 36 anticipated, 58 partly, 30 missed.
- Usefulness: 3.0 / 5 on average.
- Top-player games (Art of War, 3): both forecasts picked 1 of 3; in the Votann-Tyranids and Emperor's Children-Iron Hands games both leaned slightly (52-55%) to the side that lost. Pip's biggest misses there were deployment assumptions (a Terminator brick planned in Deep Strike that was deployed) and unstated wargear filled with defaults.

**Page faults the test exposed (fixed the same day).** Characters written as "X (Enhancement: Y) leading N Unit" lost their unit (19 of 22 rosters were short). Army rules were applied to units they don't cover. Mixed-model units counted every model at the toughest profile and gave every model every weapon. List wargear replaced the whole loadout. "Meganobz" matched "Nobz" for attachments.

**Still open.** Several new detachments are missing from the rules data, Pip often misjudges reserves, and it tends to plan around fixed secondaries when most players draw tactical ones.

**Caveats.** Auto-captions garble unit names; several winners are inferred from running scores; two games (TT-17 draw, TT-19 unclear) have no winner; 23 decided games give wide error bars.

## Re-run after the rules and assumptions fixes (1 December 2026)

Same 25 games, fresh blind analyses from the updated page (no deployment given, as in the videos), graded against the same record of what decided each game.

| | First run | Re-run |
|---|---|---|
| Pip winners picked (23 decided) | 14 | 13 |
| Pip Brier | 0.245 | 0.240 |
| Predictions hit (expected) | 79 of 143 (73) | 77 of 142 (72) |
| Decisive factors anticipated / partly / missed | 36 / 58 / 30 | 30 / 64 / 30 |
| Usefulness (1-5) | 3.0 | 3.0 (4 games up, 4 down) |
| Rules errors found by graders | 84 | 76 |
| List errors | 95 | 96 |

- No measurable improvement overall; the differences are within run-to-run noise. Rules errors fell about 10%.
- Pip's deployment and reserve guesses were right 100 times and wrong 95: from a list alone, deployment is close to a coin flip. Its alternative plans covered a wrong guess in only 6 of 25 games. The deployment box helps when the user fills it in; guessing doesn't.
- The repeated misses are now game-play rules, not data: Precision attacks on characters, the new Heroic Intervention timing, mission rules such as Punishment and condemn targeting, opening tempo, and turn-1 reserve tricks. These point to the scoring planner and a mission-rules pass as the next work.
