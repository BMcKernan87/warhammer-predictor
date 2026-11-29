"""Baselines and the statistical winner model.

Every model maps feature rows to probabilities [A, B, draw]. Training data is
side-flip augmented (A<->B, features negated) so predictions are symmetric:
swapping the two armies swaps P(A) and P(B).
"""

from __future__ import annotations

import pickle
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression

from .features import FEATURE_NAMES, V1_FEATURES, History
from .metrics import CLASSES

_FLIP = {"A": "B", "B": "A", "draw": "draw"}


def _draw_rate(y: list[str], prior: float = 0.03, strength: float = 20.0) -> float:
    draws = sum(o == "draw" for o in y)
    return (draws + prior * strength) / (len(y) + strength)


class BaseRate:
    """B1-style baseline: symmetric, uses only the (shrunk) training draw rate."""

    model_id = "baseline-base-rate"

    def fit(self, X: np.ndarray, y: list[str]) -> "BaseRate":
        self.draw = _draw_rate(y)
        return self

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        p = (1 - self.draw) / 2
        return np.tile([p, p, self.draw], (len(X), 1))


@dataclass
class LogisticWinner:
    """Regularized multinomial logistic model on a chosen subset of features."""

    features: list[str] = field(default_factory=lambda: list(FEATURE_NAMES))
    C: float = 0.5  # strong regularization: data is small and noisy
    model_id: str = "logistic-full"

    def _cols(self, X: np.ndarray) -> np.ndarray:
        return X[:, [FEATURE_NAMES.index(f) for f in self.features]]

    def fit(self, X: np.ndarray, y: list[str]) -> "LogisticWinner":
        Xs = self._cols(X)
        Xa = np.vstack([Xs, -Xs])
        ya = list(y) + [_FLIP[o] for o in y]
        self.draw_floor = _draw_rate(y)
        self.clf = LogisticRegression(C=self.C, max_iter=2000)
        self.clf.fit(Xa, ya)
        return self

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        raw = self.clf.predict_proba(self._cols(X))
        out = np.zeros((len(X), 3))
        for j, c in enumerate(self.clf.classes_):
            out[:, CLASSES.index(c)] = raw[:, j]
        if "draw" not in self.clf.classes_:  # no draws in training: use shrunk draw rate
            out[:, :2] *= 1 - self.draw_floor
            out[:, 2] = self.draw_floor
        return out

    def coefficients(self) -> dict[str, dict[str, float]]:
        return {
            c: dict(zip(self.features, map(float, row)))
            for c, row in zip(self.clf.classes_, np.atleast_2d(self.clf.coef_))
        }


def model_zoo() -> dict[str, object]:
    """Frozen comparison set (baselines first). Decide this before looking at test data."""
    return {
        "base_rate": BaseRate(),
        "faction_only": LogisticWinner(features=["faction_diff"], model_id="baseline-faction"),
        "elo_only": LogisticWinner(features=["elo_diff"], model_id="baseline-elo"),
        "full": LogisticWinner(features=list(V1_FEATURES), model_id="logistic-full-v1"),
        "full_v2": LogisticWinner(features=list(FEATURE_NAMES), model_id="logistic-full-v2-event-record"),
    }

CANDIDATES = ("full", "full_v2")


def army_model() -> LogisticWinner:
    """Army-vs-army model: faction and detachment only, for when the players are unknown."""
    return LogisticWinner(features=["faction_diff", "detachment_diff"], model_id="army-only")


@dataclass
class TrainedPredictor:
    """A fitted model plus the history (ratings, priors) needed to featurize new packets."""

    model: object
    history: History
    trained_through: str  # ISO date of the last training game
    n_train: int

    def save(self, path: str | Path) -> None:
        Path(path).write_bytes(pickle.dumps(self))

    @staticmethod
    def load(path: str | Path) -> "TrainedPredictor":
        # Only load model files you created yourself: pickle can execute code.
        return pickle.loads(Path(path).read_bytes())
