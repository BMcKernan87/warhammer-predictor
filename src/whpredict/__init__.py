"""Warhammer 40K matchup prediction engine.

Layers (see docs/ARCHITECTURE.md):
  schemas   - typed data contracts (game records, pregame packets, forecasts)
  data      - CSV loading, validation, leakage-safe splits
  ratings   - time-forward Elo player ratings
  features  - pregame feature construction (no outcome leakage)
  models    - baselines and the statistical winner model
  metrics   - Brier, log loss, accuracy, game-level bootstrap
  combat    - exact damage / kill distributions
  scoring   - config-driven mission VP ledger with caps
  outlook   - per-round outlook contract (expected VP, goals, threats)
  forecast  - assemble and lock (hash) forecasts
"""

__version__ = "0.1.0"
