"""Pre-registered test of Tabletop Herald's displayed player rank as a skill signal.

See docs/PREREGISTRATION_2026-11-28_rank.md. The rank is a snapshot taken
before the test events were played, so it carries no information about them.
Because past ranks were never recorded, the rank's weight can only be fitted on
the test events themselves; it is therefore fitted leave-one-event-out (LOEO):
each event is predicted by a model fitted on the other test events only.
"""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression

from .features import walk
from .metrics import CLASSES, accuracy_per_game, bootstrap_mean_diff, brier_per_game, logloss_per_game
from .models import model_zoo
from .schemas import GameRecord

UNRANKED = 3000  # rank assigned to players with no displayed rank (worse than any seen)


def load_snapshot(path: str | Path) -> dict[tuple[str, str], int]:
    """{(event_id, 'th:handle'): rank}; unranked players get UNRANKED."""
    out = {}
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        event, rest = line.split("|", 1)
        for item in rest.split():
            handle, _, rank = item.rpartition(":")
            out[(event, f"th:{handle}")] = int(rank) if rank else UNRANKED
    return out


def rank_diff(snapshot: dict, event_id: str, a: str, b: str) -> float | None:
    """log(rank_B) - log(rank_A): positive favours A. None if either player wasn't in the snapshot."""
    ra, rb = snapshot.get((event_id, a)), snapshot.get((event_id, b))
    if ra is None or rb is None:
        return None
    return math.log(min(rb, UNRANKED)) - math.log(min(ra, UNRANKED))


def _event_id(r: GameRecord) -> str:
    return r.packet.game_id.split("-")[1]


def _probs_from_binary(p_a: np.ndarray, draw: float) -> np.ndarray:
    return np.column_stack([p_a * (1 - draw), (1 - p_a) * (1 - draw), np.full(len(p_a), draw)])


def run(history_games: list[GameRecord], test_games: list[GameRecord], snapshot: dict,
        n_boot: int = 5000) -> dict:
    # 1. Frozen models fitted on history only; test features see all earlier results.
    train_rows = list(walk(history_games))
    Xtr = np.array([f for _, f in train_rows]); ytr = [r.winner for r, _ in train_rows]
    test_ids = {r.packet.game_id for r in test_games}
    test_rows = [(r, f) for r, f in walk(history_games + test_games) if r.packet.game_id in test_ids]

    rows = []
    for r, f in test_rows:
        d = rank_diff(snapshot, _event_id(r), r.packet.player_a, r.packet.player_b)
        if d is not None:
            rows.append((r, f, d))
    y = [r.winner for r, _, _ in rows]
    X = np.array([f for _, f, _ in rows])
    D = np.array([d for _, _, d in rows])
    events = np.array([_event_id(r) for r, _, _ in rows])

    zoo = model_zoo()
    probs = {}
    for name in ("base_rate", "elo_only", "full"):
        probs[name] = zoo[name].fit(Xtr, ytr).predict_proba(X)
    draw = float(np.mean([o == "draw" for o in ytr]))

    # 2. Rank models, leave-one-event-out on decisive test games, symmetric (no intercept).
    p_rank = np.zeros(len(rows)); p_stack = np.zeros(len(rows))
    full_logit = np.log(np.clip(probs["full"][:, 0], 1e-6, 1)) - np.log(np.clip(probs["full"][:, 1], 1e-6, 1))
    for ev in np.unique(events):
        tr = (events != ev) & np.array([o != "draw" for o in y]); te = events == ev
        yy = np.array([o == "A" for o in y])[tr].astype(int)
        for target, feats in ((p_rank, D[:, None]), (p_stack, np.column_stack([D, full_logit]))):
            Xa = np.vstack([feats[tr], -feats[tr]]); ya = np.concatenate([yy, 1 - yy])
            m = LogisticRegression(C=1.0, fit_intercept=False).fit(Xa, ya)
            target[te] = m.predict_proba(feats[te])[:, 1]
    probs["rank_only"] = _probs_from_binary(p_rank, draw)
    probs["full_plus_rank"] = _probs_from_binary(p_stack, draw)

    per = {k: {"brier": brier_per_game(p, y), "logloss": logloss_per_game(p, y), "acc": accuracy_per_game(p, y)}
           for k, p in probs.items()}
    summary = {k: {"brier": float(v["brier"].mean()), "logloss": float(v["logloss"].mean()),
                   "accuracy": float(np.nanmean(v["acc"]))} for k, v in per.items()}
    decisive = np.array([o != "draw" for o in y])
    better_ranked_won = ((D > 0) & np.array([o == "A" for o in y])) | ((D < 0) & np.array([o == "B" for o in y]))
    informative = decisive & (D != 0)
    return {
        "n_test_games": len(test_rows), "n_with_snapshot": len(rows),
        "n_events": int(len(np.unique(events))),
        "models": summary,
        "primary_rank_vs_elo": {"brier_diff": bootstrap_mean_diff(per["rank_only"]["brier"], per["elo_only"]["brier"], n_boot)},
        "secondary_full_plus_rank_vs_full": {"brier_diff": bootstrap_mean_diff(per["full_plus_rank"]["brier"], per["full"]["brier"], n_boot)},
        "better_ranked_player_won": {"rate": float(better_ranked_won[informative].mean()) if informative.any() else None,
                                     "n": int(informative.sum())},
    }
