"""Leakage-safe pregame features.

``History`` accumulates results game by game. ``features(packet)`` only reads
state built from games played on *earlier dates* (``walk`` enforces this by
computing all features for a date before updating with that date's results).

All features are antisymmetric (A minus B), so swapping sides negates them.
"""

from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass, field
from itertools import groupby
from typing import Iterable, Iterator

import numpy as np

from .schemas import GameRecord, MatchPacket

FEATURE_NAMES = [
    "elo_diff",           # player rating difference / 400
    "faction_diff",       # shrunk faction win-rate logit difference
    "detachment_diff",    # shrunk detachment win-rate logit, shrunk toward its faction
    "mission_diff",       # faction performance on its own primary mission card
    "first_turn",         # +1 A goes first, -1 B, 0 unknown
    "experience_diff",    # log(1 + games played) difference
    "event_record_diff",  # net wins so far in this event (wins - losses)/2, A minus B
]

# Frozen feature set of the v1 model, evaluated on 2026-11-28. Never edit this list.
V1_FEATURES = FEATURE_NAMES[:6]


@dataclass
class EloConfig:
    initial: float = 1500.0
    k: float = 24.0


@dataclass
class _Tally:
    score: float = 0.0  # wins + 0.5 * draws
    n: int = 0

    def add(self, s: float) -> None:
        self.score += s
        self.n += 1


def _shrunk_logit(t: _Tally, prior_p: float, strength: float) -> float:
    """Empirical-Bayes win rate shrunk toward prior_p, as a logit."""
    p = (t.score + strength * prior_p) / (t.n + strength)
    p = min(max(p, 1e-3), 1 - 1e-3)
    return math.log(p / (1 - p))


def _logit_to_p(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-x))


@dataclass
class History:
    elo: EloConfig = field(default_factory=EloConfig)
    shrink_faction: float = 20.0
    shrink_detachment: float = 15.0
    shrink_mission: float = 15.0
    ratings: dict[str, float] = field(default_factory=dict)
    games_played: dict[str, int] = field(default_factory=lambda: defaultdict(int))
    faction: dict[str, _Tally] = field(default_factory=lambda: defaultdict(_Tally))
    detachment: dict[tuple[str, str], _Tally] = field(default_factory=lambda: defaultdict(_Tally))
    mission: dict[tuple[str, str], _Tally] = field(default_factory=lambda: defaultdict(_Tally))
    event_record: dict[tuple, _Tally] = field(default_factory=lambda: defaultdict(_Tally))
    n_games: int = 0

    # ---- reading -------------------------------------------------------
    def rating(self, player: str) -> float:
        return self.ratings.get(player, self.elo.initial)

    def faction_logit(self, faction: str) -> float:
        return _shrunk_logit(self.faction[faction], 0.5, self.shrink_faction)

    def detachment_logit(self, faction: str, detachment: str | None) -> float:
        base = self.faction_logit(faction)
        if not detachment:
            return base
        return _shrunk_logit(self.detachment[(faction, detachment)], _logit_to_p(base), self.shrink_detachment)

    def mission_logit(self, faction: str, mission: str | None) -> float:
        base = self.faction_logit(faction)
        if not mission:
            return base
        return _shrunk_logit(self.mission[(faction, mission)], _logit_to_p(base), self.shrink_mission)

    def features(self, p: MatchPacket) -> np.ndarray:
        ft = {"A": 1.0, "B": -1.0}.get(p.first_turn or "", 0.0)
        return np.array([
            (self.rating(p.player_a) - self.rating(p.player_b)) / 400.0,
            self.faction_logit(p.faction_a) - self.faction_logit(p.faction_b),
            (self.detachment_logit(p.faction_a, p.detachment_a) - self.faction_logit(p.faction_a))
            - (self.detachment_logit(p.faction_b, p.detachment_b) - self.faction_logit(p.faction_b)),
            (self.mission_logit(p.faction_a, p.mission_a) - self.faction_logit(p.faction_a))
            - (self.mission_logit(p.faction_b, p.mission_b) - self.faction_logit(p.faction_b)),
            ft,
            math.log1p(self.games_played[p.player_a]) - math.log1p(self.games_played[p.player_b]),
            self._event_net(p, p.player_a) - self._event_net(p, p.player_b),
        ])

    def _event_net(self, p: MatchPacket, player: str) -> float:
        if not p.event:
            return 0.0
        t = self.event_record.get((p.event, p.date, player))
        return 0.0 if t is None else t.score - t.n / 2

    # ---- writing -------------------------------------------------------
    def update(self, r: GameRecord) -> None:
        p = r.packet
        s_a = {"A": 1.0, "B": 0.0, "draw": 0.5}[r.winner]
        ra, rb = self.rating(p.player_a), self.rating(p.player_b)
        expected_a = 1.0 / (1.0 + 10 ** ((rb - ra) / 400.0))
        delta = self.elo.k * (s_a - expected_a)
        self.ratings[p.player_a] = ra + delta
        self.ratings[p.player_b] = rb - delta
        if p.event:
            self.event_record[(p.event, p.date, p.player_a)].add(s_a)
            self.event_record[(p.event, p.date, p.player_b)].add(1 - s_a)
        self.games_played[p.player_a] += 1
        self.games_played[p.player_b] += 1
        if p.faction_a != p.faction_b:  # mirror matches carry no faction signal
            self.faction[p.faction_a].add(s_a)
            self.faction[p.faction_b].add(1 - s_a)
            if p.detachment_a:
                self.detachment[(p.faction_a, p.detachment_a)].add(s_a)
            if p.detachment_b:
                self.detachment[(p.faction_b, p.detachment_b)].add(1 - s_a)
            if p.mission_a:
                self.mission[(p.faction_a, p.mission_a)].add(s_a)
            if p.mission_b:
                self.mission[(p.faction_b, p.mission_b)].add(1 - s_a)
        self.n_games += 1


def walk(records: Iterable[GameRecord], history: History | None = None) -> Iterator[tuple[GameRecord, np.ndarray]]:
    """Yield (record, pregame features) in date order, updating history after each date.

    Games in the same (date, round) slot never see each other's results; a later
    round of the same event does see earlier rounds.
    """
    h = history if history is not None else History()
    key = lambda r: (r.packet.date, r.packet.round or 0)
    ordered = sorted(records, key=lambda r: (*key(r), r.packet.game_id))
    for _, same_day in groupby(ordered, key=key):
        day = list(same_day)
        feats = [h.features(r.packet) for r in day]
        yield from zip(day, feats)
        for r in day:
            h.update(r)


def build_history(records: Iterable[GameRecord]) -> History:
    h = History()
    for _ in walk(records, h):
        pass
    return h
