"""Assemble a forecast from a pregame packet and lock it with a SHA-256 hash.

The runner accepts ``MatchPacket`` (no outcome fields) - never a GameRecord.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import json
from pathlib import Path

import numpy as np

from . import __version__
from .data import packet_sha256
from .models import TrainedPredictor
from .outlook import RoundVPModel, build_outlook
from .schemas import Forecast, MatchPacket, ThreatEntry, WinProbabilities
from .scoring import ScoringConfig

MIN_FACTION_GAMES = 5


def make_forecast(
    predictor: TrainedPredictor,
    packet: MatchPacket,
    vp_model: RoundVPModel | None = None,
    scoring: ScoringConfig = ScoringConfig(),
    mission_notes: dict[str, list[str]] | None = None,
    threats_a: list[ThreatEntry] | None = None,
    threats_b: list[ThreatEntry] | None = None,
) -> Forecast:
    h = predictor.history
    unknowns, assumptions = [], [
        f"Model trained on {predictor.n_train} games through {predictor.trained_through}.",
        "Probabilities are not yet shown to be calibrated; see the backtest report.",
    ]
    fa, fb = h.faction[packet.faction_a].n, h.faction[packet.faction_b].n
    pa, pb = h.games_played[packet.player_a], h.games_played[packet.player_b]
    for name, n in ((packet.faction_a, fa), (packet.faction_b, fb)):
        if n < MIN_FACTION_GAMES:
            unknowns.append(f"Faction '{name}' has only {n} games in history; its strength estimate is mostly prior.")
    for name, n in ((packet.player_a, pa), (packet.player_b, pb)):
        if n == 0:
            unknowns.append(f"Player '{name}' unrated; assumed average skill.")
    if packet.first_turn is None:
        unknowns.append("First turn unknown.")

    if fa == 0 and fb == 0 and pa == 0 and pb == 0:
        status, wp, winner, conf = "abstain", None, None, None
    else:
        status = "conditional" if unknowns else "supported"
        probs = predictor.model.predict_proba(h.features(packet)[None, :])[0]
        wp = WinProbabilities(a=float(probs[0]), b=float(probs[1]), draw=float(1 - probs[0] - probs[1]))
        winner = ("A", "B", "draw")[int(np.argmax(probs))]
        conf = float(probs.max())

    created = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
    return Forecast(
        forecast_id=f"{packet.game_id}-{created:%Y%m%dT%H%M%SZ}",
        game_id=packet.game_id,
        created_at=created,
        engine_version=__version__,
        model_id=getattr(predictor.model, "model_id", type(predictor.model).__name__),
        rules_snapshot=packet.rules_snapshot,
        status=status,
        win_probabilities=wp,
        predicted_winner=winner,
        confidence=conf,
        rounds=build_outlook(packet, vp_model, scoring, mission_notes, threats_a, threats_b),
        threats_a_to_b=threats_a or [],
        threats_b_to_a=threats_b or [],
        assumptions=assumptions,
        unknowns=unknowns,
        packet_sha256=packet_sha256(packet),
    )


def _digest(f: Forecast) -> str:
    body = f.model_dump(mode="json", exclude={"sha256"})
    return hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()


def lock(f: Forecast, out_dir: str | Path) -> Path:
    """Write the forecast with its hash. Refuses to overwrite an existing lock."""
    locked = f.model_copy(update={"sha256": _digest(f)})
    out = Path(out_dir) / f"{locked.forecast_id}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists():
        raise FileExistsError(f"{out} is already locked; forecasts are immutable")
    out.write_text(json.dumps(locked.model_dump(mode="json"), indent=2))
    return out


def verify(path: str | Path) -> bool:
    f = Forecast.model_validate_json(Path(path).read_text())
    return f.sha256 is not None and f.sha256 == _digest(f)
