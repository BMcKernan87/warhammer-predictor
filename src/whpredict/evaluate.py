"""Time-forward backtest with frozen baselines and paired, game-level comparisons."""

from __future__ import annotations

import datetime as dt

import numpy as np

from .features import History, walk
from .metrics import (accuracy_per_game, bootstrap_mean_diff, brier_per_game,
                      logloss_per_game, reliability_table)
from .models import TrainedPredictor, model_zoo
from .schemas import GameRecord

MIN_TRAIN_GAMES = 30


def train(records: list[GameRecord], model_name: str = "full") -> TrainedPredictor:
    history = History()
    X, y = [], []
    for r, f in walk(records, history):
        X.append(f)
        y.append(r.winner)
    if len(X) < MIN_TRAIN_GAMES:
        raise ValueError(f"need at least {MIN_TRAIN_GAMES} games to train, got {len(X)}")
    model = model_zoo()[model_name].fit(np.array(X), y)
    last = max(r.packet.date for r in records)
    return TrainedPredictor(model=model, history=history, trained_through=last.isoformat(), n_train=len(X))


def backtest(records: list[GameRecord], cutoff: dt.date, n_boot: int = 5000) -> dict:
    """Fit every model on games before ``cutoff``; score on games on/after it.

    Ratings and priors keep walking forward through the test period (each test
    game only sees results from earlier dates), but model coefficients are
    frozen at the cutoff.
    """
    rows = list(walk(records))
    train_rows = [(r, f) for r, f in rows if r.packet.date < cutoff]
    test_rows = [(r, f) for r, f in rows if r.packet.date >= cutoff]
    if len(train_rows) < MIN_TRAIN_GAMES:
        raise ValueError(f"need at least {MIN_TRAIN_GAMES} training games before {cutoff}, got {len(train_rows)}")
    if not test_rows:
        raise ValueError(f"no test games on or after {cutoff}")

    Xtr = np.array([f for _, f in train_rows]); ytr = [r.winner for r, _ in train_rows]
    Xte = np.array([f for _, f in test_rows]); yte = [r.winner for r, _ in test_rows]

    per_game: dict[str, dict[str, np.ndarray]] = {}
    summary: dict[str, dict] = {}
    for name, model in model_zoo().items():
        probs = model.fit(Xtr, ytr).predict_proba(Xte)
        b, ll, acc = brier_per_game(probs, yte), logloss_per_game(probs, yte), accuracy_per_game(probs, yte)
        per_game[name] = {"brier": b, "logloss": ll, "acc": acc}
        summary[name] = {
            "brier": float(b.mean()),
            "logloss": float(ll.mean()),
            "accuracy": float(np.nanmean(acc)) if not np.all(np.isnan(acc)) else None,
        }
        if name == "full":
            full_probs = probs
            coefs = model.coefficients()

    baselines = [k for k in summary if k != "full"]
    strongest = min(baselines, key=lambda k: summary[k]["brier"])
    comparisons = {
        k: {
            "brier_diff": bootstrap_mean_diff(per_game["full"]["brier"], per_game[k]["brier"], n_boot),
            "logloss_diff": bootstrap_mean_diff(per_game["full"]["logloss"], per_game[k]["logloss"], n_boot),
        }
        for k in baselines
    }
    beats = comparisons[strongest]["brier_diff"]["hi"] < 0
    return {
        "cutoff": cutoff.isoformat(),
        "n_train": len(train_rows),
        "n_test": len(test_rows),
        "test_draws": sum(o == "draw" for o in yte),
        "models": summary,
        "strongest_baseline": strongest,
        "full_vs_baselines": comparisons,
        "gate_beats_strongest_baseline_95ci": bool(beats),
        "reliability_p_a_win": reliability_table(full_probs[:, 0], yte),
        "full_model_coefficients": coefs,
        "note": (
            "Differences are full minus baseline (negative = full model better). "
            "The gate passes only if the 95% CI upper bound for the Brier difference "
            "against the strongest baseline is below zero."
        ),
    }
