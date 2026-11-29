# Pre-registration: Tabletop Herald player rank as a skill signal

Written and committed 2026-11-28 (evening, MST), before any test event was played.

## Why

The previous holdout showed the model is limited by player coverage: most
players had no rating history. Tabletop Herald displays a ranking for each
player. It can't be back-tested on past games (today's rank already includes
those results), so it is tested forward, on events not yet played.

## Snapshot (the evidence)

`data/private/rank_snapshots/2026-11-28_december_events.txt` (not in git; it
contains player handles). SHA-256:

```
707c6496bd5823c1b827a2113815727290f6a5414bf1b613c62e5c6d1cb56fb4
```

It records the displayed rank (lower = better; blank = unranked) of every
registered player on each test event's public Players page, captured
2026-11-28 ~17:15 MST.

## Test events (selection rule fixed now)

All upcoming Tabletop Herald Germany singles ("Classic") events dated
2026-11-29 to 2026-12-20 with 10+ registered players on 2026-11-28, excluding
online events. Ten events:

| id | event | date |
|---|---|---|
| 5XFY9hfYrQNBclU | Ordo Würfelsturm III | 2026-11-29 |
| w9qwRwBqOQyCCta | BWG & Friends – Ironman 2 | 2026-12-04/05 |
| 0LzofLo7QoGYLSa | Blue & White Wolves Games 31 | 2026-12-05 |
| UQ2AgVpqLTuoB2j | Outpost XI | 2026-12-05 |
| 2ASyWWtvEjBHNTJ | 29. Schlacht im Outer Rim | 2026-12-06 |
| 45YC6PNog8pwRjK | 11. Editions Bootcamp 5 | 2026-12-12 |
| Eaud63HB0m35uO5 | Taunus Takedown V | 2026-12-12 |
| JWtCZU6icuV0zr3 | 2. Freiburger Pronol-Cup | 2026-12-20 |
| 7ZhIlJsOSZ6eYLV | Brickznmore Enjahres Clash | 2026-12-20 |
| 752XidJH6i2k9Dn | WOB/H#1 | 2026-12-20 |

Every event that is played with results recorded on the site is reported.
Games involving a player absent from the snapshot (late registrations) are
excluded and counted.

## Analysis (code frozen in this commit: `src/whpredict/rank_test.py`)

- **History:** every game collected before the test events (all of
  `data/private/tabletop_herald` and `data/holdout/tabletop_herald`, plus any
  further pre-November-29 events collected tonight).
- **Baselines (frozen, fitted on history):** `base_rate`, `elo_only`, `full` (v1).
- **Rank feature:** log(rank_B) − log(rank_A), unranked = 3000.
- **`rank_only`:** symmetric logistic on the rank feature, fitted
  leave-one-event-out across the test events (the rank's weight can't be
  learned from history).
- **`full_plus_rank`:** same, on [rank feature, v1 log-odds].
- **Primary:** Brier(rank_only) − Brier(elo_only), paired game-level bootstrap,
  5,000 resamples. Rank "works" if the 95% CI upper bound is below zero.
- **Secondary:** Brier(full_plus_rank) − Brier(full); rate at which the
  better-ranked player wins decisive games.
- Results are published whether favourable or not.

## Known limits

Likely 150–250 games: intervals will be wide. LOEO fitting uses test-period
data for one coefficient (documented above). Ranks of unranked players are
imputed. The rank's own formula is unknown to us.
