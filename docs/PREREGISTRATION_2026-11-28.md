# Pre-registration: holdout test of v1 and v2 (frozen 2026-11-28)

Written and committed before any holdout data was collected.

**Models (frozen in this commit):** `base_rate`, `faction_only`, `elo_only`,
`full` (v1 features), `full_v2` (v1 + `event_record_diff`: net wins so far in
the same event, A minus B). No hyperparameters change.

**Training data:** the 1,265 games from the 7 Tabletop Herald events listed in
DATA.md, all dates.

**Holdout:** Tabletop Herald singles events (Classic, Warhammer 40k, results
recorded) not yet collected, ending on or before 2026-11-28. Every such event
collected is reported; none dropped for its result. Events dated after the
training cutoff of 2026-11-22 are preferred; earlier uncollected events are
eligible because no model has seen them.

**Metric and gate:** multiclass Brier per game, paired game-level bootstrap
(5,000 resamples). A candidate passes if the 95% CI upper bound of
(candidate − strongest baseline) is below zero. Log loss and accuracy reported
alongside. Results are published whether favourable or not.

**Known limits:** a small holdout (likely 100–250 games) gives wide intervals;
a failure to pass is not evidence of no effect.
