# whpredict — Warhammer 40K matchup prediction

Predicts the winner of a 40K game from pregame information, and produces a
per-round outlook (expected VP, goals, priority trades) for each side.

Built in the order of the revised plan: **winner prediction first, tactical
analysis second**. Nothing in here claims accuracy it hasn't demonstrated —
every model is compared against frozen baselines on games it never trained on.

## What works now

| Layer | Status |
|---|---|
| Data contracts (`schemas.py`) | Pregame `MatchPacket` has no outcome fields, so forecasts can't see results by construction |
| Games CSV loader (`data.py`) | Validates every row, rejects duplicates and winner/VP contradictions |
| Winner model (`features.py`, `models.py`) | Time-forward Elo, shrunk faction / detachment / own-mission-card priors, first turn, experience; regularized logistic model; side-symmetric |
| Backtest (`evaluate.py`) | Time-forward split, 4 frozen models (base rate, faction-only, Elo-only, full), Brier / log loss / accuracy, paired game-level bootstrap, calibration table, pass/fail gate |
| Combat kernel (`combat.py`) | Exact distributions: variable attacks/damage, rerolls, Twin-linked, Lethal/Sustained Hits, invulns, damage reduction, Feel No Pain, overkill, multi-weapon volleys. Verified against dice-by-dice simulation |
| Scoring ledger (`scoring.py`) | Primary cap (45) and optional secondary / per-round caps; pace-to-cap |
| Per-round outlook (`outlook.py`) | Expected VP per round from historical round scores; tempo, pace, priority-trade and endgame goals |
| Forecasts (`forecast.py`) | supported / conditional / abstain status, SHA-256 locked and tamper-checked |

## Not done yet (and why)

- **Real data.** No real games are included. The model needs a games CSV
  (see `docs/DATA.md`); its usefulness depends entirely on that.
- **Best-move policy.** Goals are heuristics, labelled as such. A validated
  move-selection policy is a later milestone, gated on simulator accuracy.
- **Full-game simulation and geometry.** Deliberately deferred per the plan.
- **11th-edition rules verification.** The wound table defaults to the
  10th-edition chart and Devastating Wounds raises an error until its current
  wording is confirmed. Unit profiles must come from your verified rules.

## Quick start

```bash
pip install -e ".[dev]"
pytest

# Try the pipeline end to end on SYNTHETIC data (not real results)
whpredict synthetic --out /tmp/syn.csv --n 2000
whpredict backtest  --games /tmp/syn.csv --cutoff 2026-12-21 --out reports/backtest.json
whpredict train     --games /tmp/syn.csv --out /tmp/model.pkl

# Real use
whpredict validate --games data/games.csv
whpredict backtest --games data/games.csv --cutoff 2026-10-01
whpredict train    --games data/games.csv --out model.pkl
whpredict forecast --model model.pkl --packet my_game.packet.json \
    --games data/games.csv --units-a army_a.json --units-b army_b.json \
    --mission-notes missions.json --lock-dir reports/forecasts
whpredict combat   --weapons weapons.json --target target.json
```

## How much data you need

The synthetic tests make the point concrete: with a real, planted skill and
faction signal, **~240 test games was not enough** to beat the best baseline
with a 95% confidence interval; **~600 was**. Plan for hundreds of games with
player names, factions, detachments and mission cards — ideally from tournament
exports — before trusting winner predictions.

## The three Art of War games

`data/fixtures/` holds pregame packets for TC-001, OC-002 and DN-003, built
from the battle-report transcripts. They're development fixtures only (already
studied, so never holdout data), outcomes are omitted until verified, and the
manifest lists the transcription caveats and the design lessons taken from
them.

See `docs/ARCHITECTURE.md` and `docs/DATA.md`.

## Deep matchup reports

```bash
whpredict factions --games-root data/private/tabletop_herald data/holdout/tabletop_herald
whpredict report --model model.pkl --packet game.packet.json \
    --games-root data/private/tabletop_herald data/holdout/tabletop_herald --out report.md
```

A report gives the win/draw probabilities, how often predictions at that
confidence have been right in walk-forward testing, a factor-by-factor
breakdown of what moves the prediction (player skill, faction, detachment,
experience), faction and detachment win rates with confidence intervals
(raw and adjusted for player skill), the head-to-head record, and each army's
expected game plan from sourced expert commentary in `data/playbooks.json`.
Armies without a sourced game plan say so rather than guessing.
