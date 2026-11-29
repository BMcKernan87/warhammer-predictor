"""Command-line interface. Every command prints JSON and exits non-zero on bad input."""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from pathlib import Path

from .combat import Target, Weapon, resolve_volley
from .data import load_games, write_games
from .evaluate import backtest, train
from .forecast import lock, make_forecast, verify
from .models import TrainedPredictor
from .outlook import RoundVPModel, threat_matrix
from .schemas import MatchPacket
from .scoring import ScoringConfig


def _print(obj) -> None:
    print(json.dumps(obj, indent=2, default=str))


def _load_units(path: str) -> tuple[dict[str, list[Weapon]], dict[str, Target]]:
    """units JSON: {"units": {"<name>": {"profile": {...Target}, "weapons": [{...Weapon}]}}}"""
    spec = json.loads(Path(path).read_text())["units"]
    weapons = {n: [Weapon(**w) for w in u.get("weapons", [])] for n, u in spec.items()}
    targets = {n: Target(name=n, **u["profile"]) for n, u in spec.items() if "profile" in u}
    return {n: w for n, w in weapons.items() if w}, targets


def cmd_validate(a) -> int:
    games = load_games(a.games)
    _print({"ok": True, "games": len(games),
            "first_date": games[0].packet.date if games else None,
            "last_date": games[-1].packet.date if games else None,
            "with_round_vp": sum(1 for g in games if g.round_vp_a)})
    return 0


def cmd_backtest(a) -> int:
    report = backtest(load_games(a.games), dt.date.fromisoformat(a.cutoff), n_boot=a.n_boot)
    if a.out:
        Path(a.out).parent.mkdir(parents=True, exist_ok=True)
        Path(a.out).write_text(json.dumps(report, indent=2))
    _print(report)
    return 0


def cmd_train(a) -> int:
    games = load_games(a.games)
    pred = train(games, a.model)
    pred.save(a.out)
    _print({"saved": a.out, "n_train": pred.n_train, "trained_through": pred.trained_through})
    return 0


def cmd_forecast(a) -> int:
    pred = TrainedPredictor.load(a.model)
    packet = MatchPacket.model_validate_json(Path(a.packet).read_text())
    vp_model = RoundVPModel().fit(load_games(a.games)) if a.games else None
    notes = json.loads(Path(a.mission_notes).read_text()) if a.mission_notes else None
    threats_a = threats_b = None
    if a.units_a and a.units_b:
        wa, ta = _load_units(a.units_a)
        wb, tb = _load_units(a.units_b)
        threats_a, threats_b = threat_matrix(wa, tb), threat_matrix(wb, ta)
    f = make_forecast(pred, packet, vp_model, ScoringConfig(primary_cap=a.primary_cap),
                      notes, threats_a, threats_b)
    if a.lock_dir:
        path = lock(f, a.lock_dir)
        _print({"locked": str(path), "verified": verify(path)})
    _print(f.model_dump(mode="json"))
    return 0


def cmd_combat(a) -> int:
    weapons = [Weapon(**w) for w in json.loads(Path(a.weapons).read_text())]
    target = Target(**json.loads(Path(a.target).read_text()))
    _print(resolve_volley(weapons, target).summary())
    return 0


def cmd_import_herald(a) -> int:
    from .importers.tabletop_herald import load_all
    games, reports = load_all(a.root)
    write_games(games, a.out)
    _print({"written": a.out, "games": len(games), "events": [r.__dict__ for r in reports]})
    return 0


def cmd_report(a) -> int:
    from .importers.tabletop_herald import load_all
    from .report import build
    games = []
    for root in a.games_root:
        games += load_all(root)[0]
    pred = TrainedPredictor.load(a.model)
    packet = MatchPacket.model_validate_json(Path(a.packet).read_text())
    text = build(pred, packet, games, a.playbooks, a.walk_report)
    if a.out:
        Path(a.out).write_text(text, encoding="utf-8")
    print(text)
    return 0


def cmd_factions(a) -> int:
    from . import factions as F
    from .importers.tabletop_herald import load_all
    games = []
    for root in a.games_root:
        games += load_all(root)[0]
    raw, adj = F.raw_rates(games), F.adjusted_strength(games)["factions"]
    rows = sorted(raw.items(), key=lambda kv: -(adj.get(kv[0], {}).get("vs_average_army", kv[1]["win_rate"])))
    print(f"{'faction':24s} {'games':>5s} {'raw':>6s} {'95% CI':>11s} {'skill-adj':>9s}")
    for f, r in rows:
        if r["games"] < a.min_games:
            continue
        ad = adj.get(f, {}).get("vs_average_army")
        print(f"{f:24s} {r['games']:5d} {r['win_rate']:6.1%} {r['ci95'][0]:5.0%}-{r['ci95'][1]:4.0%} "
              + (f"{ad:9.1%}" if ad is not None else f"{'—':>9s}"))
    return 0


def cmd_synthetic(a) -> int:
    from .synthetic import generate
    write_games(generate(a.n, seed=a.seed), a.out)
    _print({"written": a.out, "games": a.n, "warning": "SYNTHETIC data - for testing only"})
    return 0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="whpredict", description=__doc__)
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("validate", help="validate a games CSV")
    s.add_argument("--games", required=True); s.set_defaults(fn=cmd_validate)

    s = sub.add_parser("backtest", help="time-forward backtest vs frozen baselines")
    s.add_argument("--games", required=True); s.add_argument("--cutoff", required=True)
    s.add_argument("--n-boot", type=int, default=5000); s.add_argument("--out")
    s.set_defaults(fn=cmd_backtest)

    s = sub.add_parser("train", help="train a predictor on all games")
    s.add_argument("--games", required=True); s.add_argument("--out", required=True)
    s.add_argument("--model", default="full", choices=["full", "full_v2", "elo_only", "faction_only", "base_rate"])
    s.set_defaults(fn=cmd_train)

    s = sub.add_parser("forecast", help="forecast one pregame packet")
    s.add_argument("--model", required=True); s.add_argument("--packet", required=True)
    s.add_argument("--games", help="games CSV for per-round VP expectations")
    s.add_argument("--units-a"); s.add_argument("--units-b")
    s.add_argument("--mission-notes", help="JSON {mission name: [round 1 note, ...]}")
    s.add_argument("--primary-cap", type=int, default=45)
    s.add_argument("--lock-dir", help="write an immutable, hashed forecast here")
    s.set_defaults(fn=cmd_forecast)

    s = sub.add_parser("combat", help="exact damage distribution for a volley")
    s.add_argument("--weapons", required=True); s.add_argument("--target", required=True)
    s.set_defaults(fn=cmd_combat)

    s = sub.add_parser("import-herald", help="convert collected Tabletop Herald events to a games CSV")
    s.add_argument("--root", required=True); s.add_argument("--out", required=True)
    s.set_defaults(fn=cmd_import_herald)

    s = sub.add_parser("report", help="deep matchup report: prediction, reasoning, faction evidence, game plans")
    s.add_argument("--model", required=True); s.add_argument("--packet", required=True)
    s.add_argument("--games-root", nargs="+", required=True)
    s.add_argument("--playbooks", default="data/playbooks.json")
    s.add_argument("--walk-report", default="reports/walkforward_2026-11-28.json")
    s.add_argument("--out"); s.set_defaults(fn=cmd_report)

    s = sub.add_parser("factions", help="faction win rates, raw and adjusted for player skill")
    s.add_argument("--games-root", nargs="+", required=True)
    s.add_argument("--min-games", type=int, default=20); s.set_defaults(fn=cmd_factions)

    s = sub.add_parser("synthetic", help="write SYNTHETIC test games")
    s.add_argument("--out", required=True); s.add_argument("--n", type=int, default=600)
    s.add_argument("--seed", type=int, default=7); s.set_defaults(fn=cmd_synthetic)

    a = p.parse_args(argv)
    try:
        return a.fn(a)
    except (ValueError, FileNotFoundError, FileExistsError, NotImplementedError) as exc:
        _print({"ok": False, "error": str(exc)})
        return 2


if __name__ == "__main__":
    sys.exit(main())
