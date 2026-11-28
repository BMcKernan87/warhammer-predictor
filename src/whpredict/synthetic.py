"""SYNTHETIC game generator - for tests and demos only.

Generates games from known ground-truth effects (player skill, faction
strength, first-turn advantage) so we can check the pipeline recovers real
signal and beats baselines when signal exists. These are NOT real results and
must never be mixed into a real dataset.
"""

from __future__ import annotations

import datetime as dt
import math

import numpy as np

from .schemas import GameRecord, MatchPacket

FACTIONS = ["Faction-1", "Faction-2", "Faction-3", "Faction-4", "Faction-5", "Faction-6"]
MISSIONS = ["Mission-X", "Mission-Y", "Mission-Z"]


def generate(n_games: int = 600, n_players: int = 60, seed: int = 7,
             skill_sd: float = 0.6, faction_sd: float = 0.35, first_turn_effect: float = 0.25,
             draw_rate: float = 0.03) -> list[GameRecord]:
    rng = np.random.default_rng(seed)
    skill = rng.normal(0, skill_sd, n_players)
    fstr = dict(zip(FACTIONS, rng.normal(0, faction_sd, len(FACTIONS))))
    main_faction = rng.choice(FACTIONS, n_players)
    start = dt.date(2026, 1, 1)
    out = []
    for g in range(n_games):
        a, b = rng.choice(n_players, 2, replace=False)
        fa, fb = main_faction[a], main_faction[b]
        first = "A" if rng.random() < 0.5 else "B"
        logit = skill[a] - skill[b] + fstr[fa] - fstr[fb] + (first_turn_effect if first == "A" else -first_turn_effect)
        p_a = 1 / (1 + math.exp(-logit))
        u = rng.random()
        winner = "draw" if u < draw_rate else ("A" if rng.random() < p_a else "B")
        rounds_a, rounds_b = [], []
        for r in range(5):
            base = [6, 14, 16, 16, 14][r]
            ea = base + 3 * (logit / 2) + (2 if (first == "A") == (r == 0) else 0)
            eb = base - 3 * (logit / 2) + (2 if (first == "B") == (r == 0) else 0)
            rounds_a.append(int(max(0, rng.normal(ea, 4))))
            rounds_b.append(int(max(0, rng.normal(eb, 4))))
        va, vb = sum(rounds_a), sum(rounds_b)
        # make VP consistent with the sampled winner
        if winner == "A" and va <= vb:
            rounds_a[-1] += vb - va + 1
        elif winner == "B" and vb <= va:
            rounds_b[-1] += va - vb + 1
        elif winner == "draw":
            rounds_b[-1] += sum(rounds_a) - sum(rounds_b)
            if rounds_b[-1] < 0:
                rounds_a[-1] -= rounds_b[-1]
                rounds_b[-1] = 0
        out.append(GameRecord(
            packet=MatchPacket(
                game_id=f"SYN-{g:05d}", date=start + dt.timedelta(days=g // 4),
                rules_snapshot="SYNTHETIC", player_a=f"P{a:03d}", player_b=f"P{b:03d}",
                faction_a=fa, faction_b=fb, mission_a=str(rng.choice(MISSIONS)),
                mission_b=str(rng.choice(MISSIONS)), first_turn=first,
            ),
            winner=winner, vp_a=sum(rounds_a), vp_b=sum(rounds_b),
            round_vp_a=rounds_a, round_vp_b=rounds_b, source="SYNTHETIC",
        ))
    return out
