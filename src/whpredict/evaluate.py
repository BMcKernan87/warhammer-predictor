"""Time-forward backtest with frozen baselines and paired, game-level comparisons."""

from __future__ import annotations

import datetime as dt

import numpy as np

from .features import History, walk
from .metrics import (accuracy_per_game, bootstrap_mean_diff, brier_per_game,
                      logloss_per_game, reliability_table)
from .models import CANDIDATES, TrainedPredictor, model_zoo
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
    out = _score(Xtr, ytr, Xte, yte, n_boot)
    out.update(cutoff=cutoff.isoformat())
    return out


def evaluate_holdout(train_records: list[GameRecord], holdout_records: list[GameRecord],
                     n_boot: int = 5000) -> dict:
    """Fit on train_records only; score on holdout_records.

    Training features come from a walk over the training games alone, so no
    holdout result can influence the fitted coefficients. Holdout features come
    from a walk over everything, so each holdout game sees all results from
    earlier dates/rounds (as a real pregame forecast would).
    """
    held = {r.packet.game_id for r in holdout_records}
    if held & {r.packet.game_id for r in train_records}:
        raise ValueError("holdout and training sets overlap")
    train_rows = list(walk(train_records))
    test_rows = [(r, f) for r, f in walk(list(train_records) + list(holdout_records)) if r.packet.game_id in held]
    Xtr = np.array([f for _, f in train_rows]); ytr = [r.winner for r, _ in train_rows]
    Xte = np.array([f for _, f in test_rows]); yte = [r.winner for r, _ in test_rows]
    return _score(Xtr, ytr, Xte, yte, n_boot)


def _score(Xtr, ytr, Xte, yte, n_boot: int) -> dict:
    train_rows, test_rows = ytr, yte

    per_game: dict[str, dict[str, np.ndarray]] = {}
    probs_by: dict[str, np.ndarray] = {}
    coefs: dict[str, dict] = {}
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
        if name in CANDIDATES:
            probs_by[name] = probs
            coefs[name] = model.coefficients()

    baselines = [k for k in summary if k not in CANDIDATES]
    strongest = min(baselines, key=lambda k: summary[k]["brier"])
    comparisons = {
        cand: {
            k: {
                "brier_diff": bootstrap_mean_diff(per_game[cand]["brier"], per_game[k]["brier"], n_boot),
                "logloss_diff": bootstrap_mean_diff(per_game[cand]["logloss"], per_game[k]["logloss"], n_boot),
            }
            for k in summary if k != cand
        }
        for cand in CANDIDATES
    }
    gates = {c: comparisons[c][strongest]["brier_diff"]["hi"] < 0 for c in CANDIDATES}
    return {
        "n_train": len(train_rows),
        "n_test": len(test_rows),
        "test_draws": sum(o == "draw" for o in yte),
        "models": summary,
        "strongest_baseline": strongest,
        "candidate_comparisons": comparisons,
        "gate_beats_strongest_baseline_95ci": {c: bool(v) for c, v in gates.items()},
        "reliability_p_a_win": {c: reliability_table(p[:, 0], yte) for c, p in probs_by.items()},
        "coefficients": coefs,
        "note": (
            "Differences are candidate minus other model (negative = candidate better). "
            "The gate passes only if the 95% CI upper bound for the Brier difference "
            "against the strongest baseline is below zero."
        ),
    }
