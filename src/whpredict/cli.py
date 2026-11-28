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
