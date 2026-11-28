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

---

## Result (run 2026-11-28, after the freeze above)

Holdout: 7 events selected by the rule "uncollected singles events, 2026-11-14 to
2026-11-22, 14+ players": TBP Cup 8, BTV Cup 3, Sirs & Slaughtering 10,
V-CONquest 9, Strikeforce IX, Mosh and More 5, Taunus Takedown Anfänger II.
All reported. 163 games (Taunus contributed 2 after its garbled round-1 page
was rejected by the importer's checks).

| model | Brier | log loss | accuracy |
|---|---|---|---|
| base rate | 0.524 | 0.792 | 47% |
| faction only | 0.523 | 0.791 | 46% |
| Elo only | 0.512 | 0.780 | 56% |
| full (v1) | 0.507 | 0.775 | 54% |
| full_v2 | 0.508 | 0.775 | 54% |

- Neither candidate passes the gate (vs Elo only: v1 −0.004 [−0.018, +0.010]).
- Both beat faction-only (CIs below zero); vs base rate borderline (CI upper ≈ 0).
- **v2 rejected:** event record adds nothing (v2 − v1 = +0.0002 [−0.001, +0.001];
  coefficient ≈ 0.04). Swiss pairing equalises records and Elo already
  updates between rounds.
- 144 of 159 decisive games were predicted between 40% and 60%: most holdout
  players had no rating history. Coverage of players, not model form, is the
  binding constraint.

Full output: `reports/holdout_2026-11-28_herald.json`. These events are now
development data.
