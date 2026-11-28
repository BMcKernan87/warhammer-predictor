"""Scoring rules. Probabilities are arrays of shape (n, 3) ordered [A, B, draw]."""

from __future__ import annotations

import numpy as np

CLASSES = ("A", "B", "draw")
EPS = 1e-6  # predeclared clipping for log loss


def onehot(outcomes: list[str]) -> np.ndarray:
    y = np.zeros((len(outcomes), 3))
    for i, o in enumerate(outcomes):
        y[i, CLASSES.index(o)] = 1.0
    return y


def brier_per_game(probs: np.ndarray, outcomes: list[str]) -> np.ndarray:
    """Multiclass Brier: sum over the 3 classes of squared error (0 = perfect, 2 = worst)."""
    return ((probs - onehot(outcomes)) ** 2).sum(axis=1)


def logloss_per_game(probs: np.ndarray, outcomes: list[str]) -> np.ndarray:
    p = np.clip(probs, EPS, 1.0)
    return -np.log((p * onehot(outcomes)).sum(axis=1))


def accuracy_per_game(probs: np.ndarray, outcomes: list[str]) -> np.ndarray:
    """Winner accuracy on decisive games: argmax of A vs B. Draws are excluded (NaN)."""
    out = np.full(len(outcomes), np.nan)
    for i, o in enumerate(outcomes):
        if o != "draw":
            out[i] = float(("A" if probs[i, 0] >= probs[i, 1] else "B") == o)
    return out


def bootstrap_mean_diff(a: np.ndarray, b: np.ndarray, n_boot: int = 5000, seed: int = 0) -> dict:
    """Paired, game-level bootstrap of mean(a - b). Negative = a better for loss metrics."""
    d = np.asarray(a) - np.asarray(b)
    d = d[~np.isnan(d)]
    if len(d) == 0:
        return {"mean": float("nan"), "lo": float("nan"), "hi": float("nan"), "n": 0}
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(d), size=(n_boot, len(d)))
    means = d[idx].mean(axis=1)
    return {
        "mean": float(d.mean()),
        "lo": float(np.percentile(means, 2.5)),
        "hi": float(np.percentile(means, 97.5)),
        "n": int(len(d)),
    }


def reliability_table(p_a_win: np.ndarray, outcomes: list[str], bins: int = 5) -> list[dict]:
    """Calibration of P(A wins) on decisive games, with counts per bin."""
    rows = []
    mask = np.array([o != "draw" for o in outcomes])
    p = np.asarray(p_a_win)[mask]
    y = np.array([o == "A" for o in outcomes])[mask].astype(float)
    edges = np.linspace(0, 1, bins + 1)
    for lo, hi in zip(edges[:-1], edges[1:]):
        sel = (p >= lo) & ((p < hi) | (hi == 1.0))
        if sel.any():
            rows.append({"bin": f"{lo:.1f}-{hi:.1f}", "n": int(sel.sum()),
                         "mean_pred": float(p[sel].mean()), "observed": float(y[sel].mean())})
    return rows
