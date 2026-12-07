# "Rules in play": paired before/after check, AI-graded (2026-12-07)

Protocol: [docs/PREREGISTRATION_2026-12-07_fresh.md](../../docs/PREREGISTRATION_2026-12-07_fresh.md), amendment 3 (fixed before any packet, answer or grade). **Claude graded every game. This cannot pass the human-graded release gate and does not show better coaching. It is exploratory.**

**Why a re-run.** The baseline's packets, prompts, answers and per-game grades were lost with an ephemeral session container, so the "before" arm was re-run rather than taken from the 2026-12-07 baseline. The committed baseline aggregate is not the comparator.

**Method.** Same 18 games. Fresh collector sessions rebuilt the pre-game packets from text before round 1 (no deployment or reserves; the curator normalised nine unit names to datasheet names before any prompt was used; 7 garbled or unknown units stay unmatched). `tools/prompt_capture.js` built each prompt twice from the same packet and rules bundle (2026-11-23 export): "before" = `main` a75b010, "after" = `main` d34318a (Rules in play). Each of the 36 prompts went to its own fresh session under a random code. One fresh grader per game saw the packet, the full transcript and the two answers as X and Y in seeded random order, never the prompts; it locked the game record (winner, decisive factors, up to 7 decisions) before reading either answer. Grades were hashed before unblinding. Session that ran this had not read any baseline per-game grade.

## Results (18 games; difference = after minus before, mean per game, 95% bootstrap interval)

| Measure | Before | After | Difference per game |
|---|---|---|---|
| **Targeted rules errors (primary)** | 1 | 1 | 0.00 (−0.17 to 0.17) |
| All rules errors | 2 | 3 | +0.06 (−0.11 to 0.22) |
| List errors | 6 | 3 | −0.17 (−0.44 to 0.00) |
| Decisive factors missed (of 87) | 17 | 19 | +0.11 (−0.11 to 0.33) |
| Moves: first option matched (of 126) | 45 | 51 | +0.33 (−0.11 to 0.83) |
| Moves: among listed options | 110 | 116 | +0.33 (0.00 to 0.67) |
| Usefulness (1–5) | 3.11 | 3.22 | +0.11 (0.00 to 0.28); 2 games up, 0 down |
| Graded predictions hit | 55 of 102 (52.7 expected) | 68 of 105 (55.3 expected) | +0.72 hits (0.28 to 1.22) |
| Prediction Brier | 0.236 | 0.222 | −0.013 (−0.030 to 0.004) |
| Winner, Pip forecast | 5 of 18, Brier 0.256 | 5 of 18, Brier 0.252 | all forecasts 0.46–0.53 |

Data forecast (unchanged by this milestone): 9 of 18, Brier 0.249.

## How to read this

- **Primary measure: no difference.** The grader found one targeted rules error in each arm, so a reduction can't be shown on this set, as the baseline README predicted. The preregistered rule therefore does not support "fewer AI-graded rules errors".
- **Secondary measures lean slightly towards the new version**, but only the prediction hit count has an interval clear of zero, and that was not a preregistered primary measure. "Among listed options" and usefulness touch zero. With 18 games and one AI grader, treat all of these as hypotheses for a human-graded or larger run.
- **Winner:** both Pip forecasts sit at a coin flip; the milestone wasn't aimed at the winner.
- **Not comparable with the baseline aggregate** (different packets, grader instructions written afresh). For example, this grader counted 2 to 3 rules errors where the baseline grader counted 5.
- Two of 36 answers omitted their final section; both were kept and graded.
