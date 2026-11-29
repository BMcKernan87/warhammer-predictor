"""Walk-forward evaluation: every game is predicted by models fitted only on
games from strictly earlier dates, with features built only from earlier
results. This is the honest answer to "how accurate are the predictions?".
"""

from __future__ import annotations

from collections import defaultdict

import numpy as np

from .features import History, walk
from .metrics import accuracy_per_game, bootstrap_mean_diff, brier_per_game, logloss_per_game, reliability_table
from .models import army_model, model_zoo
from .schemas import GameRecord

MODELS = ("base_rate", "faction_only", "elo_only", "full", "army_only")


def _make(name):
    return army_model() if name == "army_only" else model_zoo()[name]


def run(records: list[GameRecord], min_train: int = 200, n_boot: int = 5000) -> dict:
    history = History()
    rows = []
    for r, f in walk(records, history):
        rows.append((r, f))
    # games each player had played before this (date, round) slot
    seen: dict[str, int] = defaultdict(int)
    by_date = defaultdict(list)
    for i, (r, _) in enumerate(rows):
        by_date[(r.packet.date, r.packet.round or 0)].append(i)
    known_arr = np.zeros(len(rows), dtype=int)
    for key in sorted(by_date):
        for i in by_date[key]:
            r = rows[i][0]
            known_arr[i] = (seen[r.packet.player_a] >= 3) + (seen[r.packet.player_b] >= 3)
        for i in by_date[key]:
            r = rows[i][0]
            seen[r.packet.player_a] += 1
            seen[r.packet.player_b] += 1

    X = np.array([f for _, f in rows]); y = [r.winner for r, _ in rows]
    dates = np.array([r.packet.date for r, _ in rows])
    preds = {m: np.full((len(rows), 3), np.nan) for m in MODELS}
    for d in sorted(set(dates)):
        tr = dates < d
        if tr.sum() < min_train:
            continue
        te = dates == d
        ytr = [y[i] for i in np.where(tr)[0]]
        for name in MODELS:
            preds[name][te] = _make(name).fit(X[tr], ytr).predict_proba(X[te])

    scored = ~np.isnan(preds["full"][:, 0])
    ys = [y[i] for i in np.where(scored)[0]]
    out = {"n_games_total": len(rows), "n_scored": int(scored.sum()),
           "first_scored_date": str(min(dates[scored])), "models": {}, "comparisons": {}}
    per = {}
    for name in MODELS:
        p = preds[name][scored]
        b, ll, acc = brier_per_game(p, ys), logloss_per_game(p, ys), accuracy_per_game(p, ys)
        per[name] = b
        out["models"][name] = {"brier": float(b.mean()), "logloss": float(ll.mean()),
                               "accuracy": float(np.nanmean(acc))}
    for base in ("base_rate", "faction_only", "elo_only"):
        out["comparisons"][f"full_vs_{base}"] = bootstrap_mean_diff(per["full"], per[base], n_boot)
    out["comparisons"]["army_only_vs_base_rate"] = bootstrap_mean_diff(per["army_only"], per["base_rate"], n_boot)
    p_army = preds["army_only"][scored]
    acc_army = accuracy_per_game(p_army, ys)
    conf_a = np.maximum(p_army[:, 0], p_army[:, 1]) / (p_army[:, 0] + p_army[:, 1])
    out["army_by_confidence"] = []
    for lo, hi in ((0.5, 0.55), (0.55, 0.6), (0.6, 0.7), (0.7, 1.01)):
        m = (conf_a >= lo) & (conf_a < hi) & ~np.isnan(acc_army)
        out["army_by_confidence"].append({"band": f"{lo:.2f}-{min(hi, 1):.2f}", "n": int(m.sum()),
                                          "accuracy": float(acc_army[m].mean()) if m.any() else None})

    p_full = preds["full"][scored]
    acc_full = accuracy_per_game(p_full, ys)
    k = known_arr[scored]
    out["by_players_known"] = {
        lbl: {"n": int(np.sum((k == v) & ~np.isnan(acc_full))),
              "accuracy": float(np.nanmean(acc_full[k == v])) if np.any(k == v) else None}
        for v, lbl in ((0, "neither_player_has_3plus_games"), (1, "one_player"), (2, "both_players"))
    }
    conf = np.maximum(p_full[:, 0], p_full[:, 1]) / (p_full[:, 0] + p_full[:, 1])
    out["by_confidence"] = []
    for lo, hi in ((0.5, 0.55), (0.55, 0.6), (0.6, 0.7), (0.7, 1.01)):
        m = (conf >= lo) & (conf < hi) & ~np.isnan(acc_full)
        out["by_confidence"].append({"band": f"{lo:.2f}-{min(hi, 1):.2f}", "n": int(m.sum()),
                                     "accuracy": float(acc_full[m].mean()) if m.any() else None})
    out["calibration_full"] = reliability_table(p_full[:, 0], ys)
    return out
