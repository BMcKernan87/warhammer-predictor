# Decision-point coaching validation (preregistered protocol v1)

**Research question:** does providing executable, conditional tactical checks improve coaching over the same scenario, rules summaries, instructions, and model without the check results? This is a controlled ablation of the planner's evidence, not a comparison against historical pregame forecast scores and not an end-to-end Claude artifact test. The unit is a decision before resolution; the actual player's subsequent choice is not the uniquely correct answer.

## Dataset and protocol

1. Pick games before viewing results. Partition by entire game/video, not turns. The three expert regression games and all 25 previously graded games are excluded. `data/decision_points/excluded_games.json` seeds the registry; 24 of the 25 recent game source URLs remain external and must be filled from the owner's private validation records before an independent holdout can be prepared. A renamed YouTube ID is rejected.
2. Capture each decision from the available pre-decision record. Include both rosters, known current state, mission/CP, observed terrain and positions, exact reaction and ability timing, candidate actions, and unknowns. Use two or more material alternatives; do not select only turning points revealed by hindsight for the holdout. Document selection and cutoff in private metadata; do not include the video's ID, transcript clock, or later result in model prompts. Free-text leakage still requires independent human audit.
3. Obtain and freeze edition- and date-matched rules for each holdout. Save a permitted source-summary snapshot JSON with keys `edition`, `as_of`, `context` (array of specific verified rule paraphrases), `references` (array of sources), `engine_compatible` (true only if the tested engine's clauses apply). Name it by the SHA-256 digest of its exact bytes plus `.json`; provide the snapshot date/digest/context/references in the packet. Unverified historical snapshots belong in development, not the holdout.
4. Freeze prompts and engine file hashes. Run each opaque task in a **separate fresh session**, same model/version/settings for paired arms, with no web, labels, transcript, other model answers, or previous game context. Do not cherry-pick or retry responses. Lock the raw output including malformed responses. Recognition is reported and excluded from primary paired estimates.
5. Grade both anonymous responses in randomized order, separately from forecasters. The grader sees the same pre-decision packet and conditional reference checks, not the later result. Human expert grades are primary; AI graders are exploratory. If actual legality cannot be verified, grade it unresolved rather than pass. Record any disagreements or postgame context separately; a later choice or die result must not alter the locked grade.
6. Report all registered decisions, missing/malformed outputs, recognition, nonhuman or unresolved grades, mismatched models, and mechanically unsupported claims. Engine agreement is not independent official-rule validation.

## Predeclared release gate

At least 40 paired, adjudicable, human-graded points across at least 20 distinct untouched games, with >=80% paired coverage; no grounded critical rules errors or unsupported mechanical claims; mean paired usefulness improvement >=0.5 on the 1–5 scale and lower bound of a seeded 95% game-cluster bootstrap interval >0. Repeated decisions from a game are correlated; resample whole games. Legality failures remain in the graded comparison, rather than being excluded. Unresolved pairs are counted as missing coverage. Grade mission economics, alternatives, enemy counterplay, uncertainty, future resources, and usefulness separately. A passing statistical gate is evidence for the tested configuration only, not proof of generalized coaching quality. Model identities/settings and session labels are self-reported; hashes are reproducibility records, not secure attestations.

## Execute

Use Node 22, from the repository root. Keep private runs beneath git-ignored `data/private/`.

```bash
node tools/decision_benchmark.js replay --observations data/decision_points/development_replays.json
mkdir -p data/private
node tools/decision_benchmark.js prepare --packets data/decision_points/development_packets.json --out data/private/decision-pilot --seed 20261201
```

Give only a single text file in the generated `prompts/` folder to each clean assistant session. The curator, not the model, reads `manifest.private.json` to obtain task IDs. Record exact model version and settings as strings.

```bash
node tools/decision_benchmark.js lock --run data/private/decision-pilot --task TASK_ID --response reply.json --model MODEL_VERSION --settings SETTINGS --session UNIQUE_SESSION
node tools/decision_benchmark.js grade-prompt --run data/private/decision-pilot --case DP-001 --out data/private/DP-001-grade.txt
node tools/decision_benchmark.js record-grade --run data/private/decision-pilot --case DP-001 --grade grader.json --kind human --grader GRADER_ID --session GRADER_SESSION
node tools/decision_benchmark.js summarize --run data/private/decision-pilot
```

The grade file must contain R1 and R2 as specified by the generated rubric. For AI grading use `--kind ai`, which is excluded from the primary release gate. The tool records even invalid JSON attempts; it refuses replacement locks and duplicate forecasting session labels. Do not send the private manifest, labels, or other variants to forecasters.

For a genuine holdout, create a new packet set with `cohort: "holdout"` and applicable rules snapshots. Pass `--registry data/private/complete-exclusions.json --rules-dir data/private/rule-snapshots` to `prepare`. The registry is an array of `{"game_id":"...","source":"canonical URL"}` covering all seeded exclusions and any other previously exposed games. Additional exclusions must be included. Source alias matching cannot prove that a game was not seen in model training or prior work.

## Retrospective pilot

The eight development cases from HO-005, HO-006 and HO-007 were selected from already reviewed games. Only paraphrased transcript observations and source locators are included, not raw transcripts. Later observations are in a separate label file. Hypothetical outcomes in options are explicitly conditional, not asserted observed states. The four independently reported scoring windows are arithmetic replays using the current mission calculator; they do not certify historical action legality. See [pilot report](../reports/decision_point_validation_2026-12-01/README.md).
