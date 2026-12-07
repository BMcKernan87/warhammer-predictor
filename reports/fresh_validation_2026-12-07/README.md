# Fresh-game baseline, AI-graded (2026-12-07)

Protocol: [docs/PREREGISTRATION_2026-12-07_fresh.md](../../docs/PREREGISTRATION_2026-12-07_fresh.md) (frozen before collection; amendments 1 and 2 before any analysis). **Claude graded every game. This cannot pass the human-graded release gate and does not show better coaching. It is an exploratory baseline.**

**Games.** 23 approved 40K 11th-edition battle reports from five channels (published 2026-10-09 to 2026-12-05). Four had no captions and one was a narrative mission, leaving 18. Transcripts, packets, prompts, answers and per-game grades are private (`data/private`-equivalent storage, not committed); this folder holds only the aggregate.

**Method.** A collector session read each video's intro (up to round 1) and built a pregame packet: armies, lists, detachments, force dispositions, deployment, and first turn where stated. No deployment or reserves were given, as in the 2026-11-30 run. `tools/prompt_capture.js` built the page's exact coach prompt from `main` with the compiled rules bundle (2026-11-23 Wahapedia export). Each prompt went to a fresh session that saw nothing else, and a separate fresh session graded the answer against the full auto-caption transcript. Scouting reports were not available to the harness, so prompts had none.

## Results (18 games)

| Measure | Result |
|---|---|
| Winners, data forecast | 10 of 18; Brier 0.263 (95% CI 0.235–0.294; coin flip 0.25) |
| Winners, Pip's list-adjusted forecast | 9 of 18; Brier 0.263 (0.231–0.298) |
| Graded predictions | 53 of 101 came true, against 51.7 expected; Brier 0.252 |
| Decisive factors | 36 anticipated, 49 partly, 15 missed |
| Usefulness (1–5) | 3.28 (3.11–3.50); thirteen 3s, five 4s |
| Rules errors | 5 in 18 games (0.28 per game, 0.11–0.50); 1 in the targeted categories (reserves), 0 for Precision, Heroic Intervention, mission rules or secondaries |
| List errors | 10 |
| Moves (deployment, reserves and up to 3 key decisions per side) | 130 decisions: Pip's first option matched 57 (44%); the real choice was among Pip's listed options 113 times (87%) |
| Short-form "40k in 40m" games (4) | usefulness 3.25, 0 rules errors |

## How to read this

- **Winner:** neither forecast beat a coin flip on these 18 games, which matches every earlier test of this size. 18 games cannot detect a few points of accuracy either way.
- **Rules errors are not comparable with the 2026-11-30 run** (76 in 25 games). This grader was told to count only clear misstatements, and the earlier rubric was different. The low count is a property of this rubric and grader as much as of Pip. A second grader or a human grader on a sample would be needed before reading anything into it.
- **Grader blind spots:** a model grading a model can share errors. Graders also see only what the captions say. Several games end without a stated final score, so some winners come from players' running totals.
- **Moves:** "among the listed options" is generous, because Pip's answer format asks for several branches. The first-option rate (44%) is the more meaningful number.
- **Separation:** the curator saw short summaries of six grades before switching the remaining graders to silent replies. A later paired comparison on these packets should be run by a session that has not read the per-game grades.

## Use

This is the baseline for the "Rules in play" milestone. Re-run the same packets with the same grader instructions and compare per-game targeted rules errors, decisive-factor misses and first-option move matches. With only one targeted rules error here, a reduction in that measure can't be shown on this set. A paired comparison would have to rest on decisive-factor misses and move matches, or on a stricter rubric fixed before the re-run.
