"""Faction analytics: raw win rates, skill-adjusted strength, detachments, matchups.

Raw win rates confound army strength with who plays the army: if strong
players favour one faction, its raw rate overstates the army. The adjusted
estimate fits P(A wins) from each player's pregame rating difference plus
faction indicators (+1 for A's faction, -1 for B's), so a faction's
coefficient is its effect after accounting for player skill.
Mirror matches and draws are excluded from rate estimates; draws count as
half a win in raw rates.
"""

from __future__ import annotations

import math
from collections import defaultdict

import numpy as np
from sklearn.linear_model import LogisticRegression

from .features import FEATURE_NAMES, walk
from .schemas import GameRecord

ELO_IDX = FEATURE_NAMES.index("elo_diff")


def wilson(score: float, n: int, z: float = 1.96) -> tuple[float, float]:
    if n == 0:
        return (0.0, 1.0)
    p = score / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (max(0.0, c - h), min(1.0, c + h))


def _score(winner: str, side: str) -> float:
    return 1.0 if winner == side else 0.5 if winner == "draw" else 0.0


def raw_rates(games: list[GameRecord], key=lambda p, s: p.faction_a if s == "A" else p.faction_b) -> dict:
    tally = defaultdict(lambda: [0.0, 0])
    for g in games:
        p = g.packet
        if p.faction_a == p.faction_b:
            continue
        for s in ("A", "B"):
            k = key(p, s)
            if k:
                tally[k][0] += _score(g.winner, s)
                tally[k][1] += 1
    return {k: {"games": n, "win_rate": sc / n, "ci95": wilson(sc, n)} for k, (sc, n) in tally.items()}


def adjusted_strength(games: list[GameRecord], min_games: int = 20, C: float = 0.5) -> dict:
    """Skill-adjusted faction effects in log-odds and as a win rate vs an average army."""
    rows = [(r, f) for r, f in walk(games) if r.winner != "draw" and r.packet.faction_a != r.packet.faction_b]
    counts = defaultdict(int)
    for r, _ in rows:
        counts[r.packet.faction_a] += 1
        counts[r.packet.faction_b] += 1
    facs = sorted(k for k, n in counts.items() if n >= min_games and k != "Unknown")
    col = {f: i + 1 for i, f in enumerate(facs)}
    X = np.zeros((len(rows), len(facs) + 1)); y = np.zeros(len(rows))
    for i, (r, f) in enumerate(rows):
        X[i, 0] = f[ELO_IDX]
        if r.packet.faction_a in col:
            X[i, col[r.packet.faction_a]] += 1
        if r.packet.faction_b in col:
            X[i, col[r.packet.faction_b]] -= 1
        y[i] = r.winner == "A"
    Xa = np.vstack([X, -X]); ya = np.concatenate([y, 1 - y])  # symmetric, no intercept
    m = LogisticRegression(C=C, fit_intercept=False, max_iter=2000).fit(Xa, ya)
    coefs = m.coef_[0]
    w = np.array([counts[f] for f in facs], dtype=float)
    eff = coefs[1:] - np.average(coefs[1:], weights=w)  # 0 = the average army a player meets
    out = {f: {"games": counts[f], "log_odds": float(e), "vs_average_army": float(1 / (1 + math.exp(-e)))}
           for f, e in zip(facs, eff)}
    return {"skill_coefficient": float(coefs[0]), "factions": out,
            "note": "Effects are regularised toward zero; small samples move little."}


def matchup_matrix(games: list[GameRecord]) -> dict:
    m = defaultdict(lambda: [0.0, 0])
    for g in games:
        p = g.packet
        if p.faction_a == p.faction_b:
            continue
        m[(p.faction_a, p.faction_b)][0] += _score(g.winner, "A"); m[(p.faction_a, p.faction_b)][1] += 1
        m[(p.faction_b, p.faction_a)][0] += _score(g.winner, "B"); m[(p.faction_b, p.faction_a)][1] += 1
    return {f"{a} vs {b}": {"games": n, "win_rate": sc / n, "ci95": wilson(sc, n)} for (a, b), (sc, n) in m.items()}


def player_skill_by_faction(games: list[GameRecord]) -> dict:
    """Average pregame rating gap of each faction's pilots vs their opponents (positive = stronger pilots)."""
    gap = defaultdict(list)
    for r, f in walk(games):
        if r.packet.faction_a == r.packet.faction_b:
            continue
        gap[r.packet.faction_a].append(f[ELO_IDX] * 400)
        gap[r.packet.faction_b].append(-f[ELO_IDX] * 400)
    return {k: float(np.mean(v)) for k, v in gap.items()}
