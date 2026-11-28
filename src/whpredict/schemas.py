"""Typed data contracts.

Key rule: a ``MatchPacket`` (what a forecast may see) has no outcome fields.
Outcomes live only on ``GameRecord``. The forecast runner accepts packets,
never records, so outcomes cannot leak into a pregame prediction by
construction.
"""

from __future__ import annotations

import datetime as dt
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Side = Literal["A", "B"]
Result = Literal["A", "B", "draw"]
MAX_ROUNDS = 5


class _Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class MatchPacket(_Frozen):
    """Everything known before the game starts. No outcomes."""

    game_id: str
    date: dt.date
    rules_snapshot: str = Field(description="e.g. '11e-2026-09-balance'; never mix snapshots silently")
    player_a: str
    player_b: str
    faction_a: str
    faction_b: str
    detachment_a: str | None = None
    detachment_b: str | None = None
    # 11th edition: each player has their own primary mission card
    # (e.g. "Priority Assets" vs "Take and Hold").
    mission_a: str | None = None
    mission_b: str | None = None
    terrain_format: str | None = Field(default=None, description="e.g. 'Crucible of Battle', 'Tipping Point'")
    layout: str | None = Field(default=None, description="Deployment/terrain layout, e.g. 'A'")
    list_a: str | None = Field(default=None, description="Optional army list text or URL")
    list_b: str | None = None
    first_turn: Side | None = Field(default=None, description="Known only if decided before the cutoff")
    event: str | None = None
    round: int | None = Field(default=None, description="Round within the event; earlier rounds' results are known before later rounds")


class GameRecord(_Frozen):
    """A finished game: packet fields plus outcome labels."""

    packet: MatchPacket
    winner: Result
    vp_a: int | None = None
    vp_b: int | None = None
    # Per-round VP, index 0 = battle round 1. None where unknown.
    round_vp_a: list[int | None] | None = None
    round_vp_b: list[int | None] | None = None
    source: str | None = Field(default=None, description="Provenance: URL, event export, etc.")

    @model_validator(mode="after")
    def _consistent(self) -> "GameRecord":
        if self.vp_a is not None and self.vp_b is not None:
            implied: Result = "A" if self.vp_a > self.vp_b else "B" if self.vp_b > self.vp_a else "draw"
            if implied != self.winner:
                # Concessions/tablings can make VP and winner disagree; that must be explicit.
                if not (self.source and "concession" in self.source.lower()):
                    raise ValueError(
                        f"{self.packet.game_id}: winner={self.winner} but VP {self.vp_a}-{self.vp_b} implies {implied}"
                    )
        for rounds in (self.round_vp_a, self.round_vp_b):
            if rounds is not None and len(rounds) > MAX_ROUNDS:
                raise ValueError(f"{self.packet.game_id}: more than {MAX_ROUNDS} rounds of VP")
        return self


class WinProbabilities(_Frozen):
    a: float
    b: float
    draw: float

    @model_validator(mode="after")
    def _normalized(self) -> "WinProbabilities":
        total = self.a + self.b + self.draw
        if abs(total - 1.0) > 1e-6 or min(self.a, self.b, self.draw) < 0:
            raise ValueError(f"probabilities must be non-negative and sum to 1 (got {total})")
        return self


class RoundOutlook(_Frozen):
    """Expected state of one battle round. Values are None when unsupported, never invented."""

    round: int
    expected_vp_a: float | None
    expected_vp_b: float | None
    goals_a: list[str]
    goals_b: list[str]
    notes: list[str] = []


class ThreatEntry(_Frozen):
    attacker: str
    target: str
    expected_damage: float
    p_destroy_unit: float
    expected_models_destroyed: float


class Forecast(_Frozen):
    forecast_id: str
    game_id: str
    created_at: dt.datetime
    engine_version: str
    model_id: str
    rules_snapshot: str
    status: Literal["supported", "conditional", "abstain"]
    win_probabilities: WinProbabilities | None
    predicted_winner: Result | None
    confidence: float | None
    rounds: list[RoundOutlook]
    threats_a_to_b: list[ThreatEntry] = []
    threats_b_to_a: list[ThreatEntry] = []
    assumptions: list[str]
    unknowns: list[str]
    packet_sha256: str
    sha256: str | None = None  # set when locked
