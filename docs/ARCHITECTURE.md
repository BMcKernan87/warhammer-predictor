# Architecture

```
games.csv ──► data.load_games ──► features.walk (time-forward) ──► models (fit) ──► TrainedPredictor
                                          │                                              │
                                          └──► evaluate.backtest (frozen baselines) ─────┤
                                                                                         ▼
pregame packet ───────────────────────────────────────────────────────► forecast.make_forecast
units JSON ──► combat.resolve_volley ──► outlook.threat_matrix ───────────────┤
games.csv ──► outlook.RoundVPModel ───────────────────────────────────────────┤
                                                                               ▼
                                                     Forecast (win probs + 5 round outlooks)
                                                               │
                                                     forecast.lock (SHA-256, immutable)
```

## Decisions

| Decision | Why |
|---|---|
| Statistical winner model before simulation | Tournament data is plentiful; simulation needs geometry and a play policy that don't exist yet |
| `MatchPacket` has no outcome fields | Leakage is impossible by construction, not by discipline |
| Features computed per date, then history updated | Same-day games can't see each other's results (tested) |
| Side-flip augmentation and antisymmetric features | Swapping armies swaps probabilities exactly (tested) |
| Strong regularization and shrinkage | Small, noisy data; avoid overfitting faction quirks |
| Gate = beat the strongest baseline with 95% CI | "Better than a coin flip" is too low a bar |
| Exact combat over Monte Carlo | Kill probabilities, not average damage; Monte Carlo kept as an independent check |
| Unsupported rules raise errors | No silent approximation of rules we haven't verified |
| Model files are pickles | Simple for now; only load files you created yourself |

## Next milestones

1. Load real games; run `backtest`; record the result even if it fails the gate.
2. Add list-level features (unit-role mix, objective-pressure count) once list
   data is structured.
3. Validate per-round expected VP against held-out round scores (MAE).
4. Board-region model and a transparent move policy, gated on step 3.
