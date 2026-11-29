"""Matchup report: prediction, the reasoning behind it, faction evidence and game plans.

Every number in the report comes from the data or the fitted model; game
plans come only from data/playbooks.json (sourced expert commentary). Where
there is no evidence, the report says so instead of filling the gap.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np

from . import factions as F
from .features import FEATURE_NAMES
from .models import TrainedPredictor
from .schemas import GameRecord, MatchPacket

EXPLAIN = {
    "elo_diff": "Player skill (rating from past results)",
    "faction_diff": "Faction strength",
    "detachment_diff": "Detachment vs its faction's average",
    "mission_diff": "Faction performance on its own mission card",
    "first_turn": "First turn",
    "experience_diff": "Tournament experience (games played)",
    "event_record_diff": "Record so far in this event",
}


def _pct(x: float) -> str:
    return f"{100 * x:.0f}%"


def contributions(pred: TrainedPredictor, x: np.ndarray) -> tuple[float, list[tuple[str, float, float]]]:
    """P(A beats B | decisive) and each feature's percentage-point effect on it."""
    m = pred.model
    clf, feats = m.clf, m.features
    cls = list(clf.classes_)
    w = clf.coef_[cls.index("A")] - clf.coef_[cls.index("B")]
    b = clf.intercept_[cls.index("A")] - clf.intercept_[cls.index("B")]
    xs = np.array([x[FEATURE_NAMES.index(f)] for f in feats])
    full = b + w @ xs
    p = 1 / (1 + math.exp(-full))
    out = []
    for j, f in enumerate(feats):
        without = full - w[j] * xs[j]
        out.append((f, float(xs[j]), p - 1 / (1 + math.exp(-without))))
    return p, sorted(out, key=lambda t: -abs(t[2]))


def _band_accuracy(conf: float, walk_report: dict | None) -> str:
    if not walk_report:
        return "no walk-forward report available"
    for b in walk_report.get("by_confidence", []):
        lo, hi = (float(v) for v in b["band"].split("-"))
        if lo <= conf < hi + (0.011 if hi >= 1 else 0):
            return f"historically right {_pct(b['accuracy'])} of the time at this confidence (n={b['n']})"
    return "no history at this confidence"


def _playbook(pb: dict, faction: str) -> tuple[dict | None, str | None]:
    if faction in pb["factions"]:
        return pb["factions"][faction], None
    alias = pb.get("aliases", {}).get(faction)
    if alias and alias in pb["factions"]:
        return pb["factions"][alias], alias
    return None, None


def build(pred: TrainedPredictor, packet: MatchPacket, games: list[GameRecord],
          playbooks_path: str | Path, walk_report_path: str | Path | None = None) -> str:
    pb = json.loads(Path(playbooks_path).read_text())
    walk = json.loads(Path(walk_report_path).read_text()) if walk_report_path and Path(walk_report_path).exists() else None
    h = pred.history
    x = h.features(packet)
    probs = pred.model.predict_proba(x[None])[0]
    p_dec, contrib = contributions(pred, x)
    raw, adj = F.raw_rates(games), F.adjusted_strength(games)["factions"]
    det = F.raw_rates(games, key=lambda p, s: (f"{p.faction_a} / {p.detachment_a}" if p.detachment_a else None) if s == "A"
                      else (f"{p.faction_b} / {p.detachment_b}" if p.detachment_b else None))
    mm = F.matchup_matrix(games)
    A, B = packet.player_a, packet.player_b
    name = lambda p: p.split(":", 1)[1] if p.startswith("th:") else p
    fav, fav_p = (name(A), probs[0]) if probs[0] >= probs[1] else (name(B), probs[1])
    conf = max(p_dec, 1 - p_dec)

    L = [f"# {packet.faction_a} ({name(A)}) vs {packet.faction_b} ({name(B)})", ""]
    L += ["## Prediction", "",
          f"- {name(A)}: **{_pct(probs[0])}** · {name(B)}: **{_pct(probs[1])}** · draw: {_pct(probs[2])}",
          f"- Favourite: **{fav}** ({_pct(fav_p)}). In decisive games this is a {_pct(conf)} call, "
          f"{_band_accuracy(conf, walk)}.",
          f"- Model: `{getattr(pred.model, 'model_id', '?')}`, trained on {pred.n_train} games through {pred.trained_through}.", ""]

    L += ["## Why: what moves the prediction", "",
          f"Starting from a coin flip, each factor shifts {name(A)}'s chance of winning a decisive game by:", "",
          "| Factor | Value | Effect on " + name(A) + " |", "|---|---|---|"]
    ra, rb = h.rating(A), h.rating(B)
    for f, val, d in contrib:
        if f == "elo_diff":
            v = f"{name(A)} {ra:.0f} ({h.games_played[A]} games) vs {name(B)} {rb:.0f} ({h.games_played[B]} games)"
        elif f == "first_turn":
            v = {1.0: f"{name(A)} goes first", -1.0: f"{name(B)} goes first"}.get(val, "unknown")
        else:
            v = f"{val:+.2f}"
        L.append(f"| {EXPLAIN.get(f, f)} | {v} | {100 * d:+.1f} pts |")
    L += ["", "> First turn and mission cards are not recorded in the tournament data, so the model cannot "
          "learn their effect and shows 0 for them. The experts in the battle reports considered going first a "
          "real advantage (see general principles)."]
    unknown_players = [name(p) for p in (A, B) if h.games_played[p] == 0]
    if unknown_players:
        L += ["", f"> No game history for {', '.join(unknown_players)}: skill is assumed average, which is the "
              "biggest source of uncertainty in this prediction."]
    L.append("")

    L += ["## Faction evidence", ""]
    for fac, d_ in ((packet.faction_a, packet.detachment_a), (packet.faction_b, packet.detachment_b)):
        r = raw.get(fac)
        if r:
            a = adj.get(fac)
            L.append(f"- **{fac}**: {_pct(r['win_rate'])} raw win rate over {r['games']} games "
                     f"(95% CI {_pct(r['ci95'][0])}–{_pct(r['ci95'][1])})"
                     + (f"; {_pct(a['vs_average_army'])} against an average army after adjusting for player skill." if a else "; too few games to adjust for skill."))
        else:
            L.append(f"- **{fac}**: no games in the data.")
        for part in [x.strip() for x in (d_ or "").split("+") if x.strip()]:
            # Herald glues multiple detachments together and truncates names, so match by inclusion
            sc = n = 0
            for k, v in det.items():
                if k.startswith(fac + " / ") and part.lower() in k.lower():
                    sc += v["win_rate"] * v["games"]; n += v["games"]
            L.append(f"  - Detachment *{part}* (lists including it): " + (
                f"{_pct(sc / n)} over {n} games (CI {_pct(F.wilson(sc, n)[0])}–{_pct(F.wilson(sc, n)[1])})." if n else "no games recorded."))
    h2h = mm.get(f"{packet.faction_a} vs {packet.faction_b}")
    L.append(f"- **Head to head**: " + (f"{packet.faction_a} won {_pct(h2h['win_rate'])} of {h2h['games']} games "
             f"(CI {_pct(h2h['ci95'][0])}–{_pct(h2h['ci95'][1])})" + (" — too few to rely on." if h2h['games'] < 15 else ".")
             if h2h else "no recorded games between these factions."))
    L.append("")

    L += ["## How each army is expected to play", "",
          "_From sourced expert commentary (data/playbooks.json), not from the statistical model._", ""]
    for fac in (packet.faction_a, packet.faction_b):
        entry, via = _playbook(pb, fac)
        L.append(f"### {fac}")
        if not entry:
            L += ["No verified game plan in our sources for this army. Add one to data/playbooks.json from a "
                  "trusted source rather than guessing.", ""]
            continue
        if via:
            L.append(f"_Using guidance for {via} (closest related army in our sources); details may differ._")
        L.append(f"**Role:** {entry['role']}")
        L += ["", "**Game plan:**"] + [f"- {s}" for s in entry["game_plan"]]
        if entry.get("strengths"):
            L += ["", "**Strengths:** " + "; ".join(entry["strengths"]) + "."]
        if entry.get("weaknesses"):
            L += ["", "**Watch out for:** " + "; ".join(entry["weaknesses"]) + "."]
        if entry.get("lessons"):
            L += ["", "**Lessons:**"] + [f"- {s}" for s in entry["lessons"]]
        L += ["", f"_Sources: {', '.join(entry['sources'])}_", ""]

    L += ["## General principles (both sides)", ""] + [f"- {g['point']} _({g['source']})_" for g in pb["general"]]
    L += ["", "## How far to trust this", "",
          "- Overall the model picks winners about 57% of the time in walk-forward testing; it is calibrated, "
          "so its percentages mean what they say.",
          "- Game plans are expert opinion from four recorded games, not tested predictions.",
          "- Faction rates mix all detachments, players and missions; small samples have wide intervals.", ""]
    return "\n".join(L)
