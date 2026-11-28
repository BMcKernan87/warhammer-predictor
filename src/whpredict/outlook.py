"""Per-round outlook: expected VP by round, goals and key threats for each side.

Expected VP per round is estimated from historical round-by-round scores in
the training data: the mean for (faction, own mission card, going first or
second) shrunk toward the mean for (faction), then toward the global mean for
that round. With no round data it returns None rather than a guess.

Goals are generated from the expected primary pace against the cap, first-turn
tempo, optional user-supplied mission notes, and the combat threat matrix.
They are heuristics, labelled as such - not optimal play.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field

from .combat import Target, Weapon, resolve_volley
from .schemas import MAX_ROUNDS, GameRecord, MatchPacket, RoundOutlook, ThreatEntry
from .scoring import ScoringConfig


@dataclass
class _Mean:
    total: float = 0.0
    n: int = 0

    def add(self, v: float) -> None:
        self.total += v
        self.n += 1


def _shrink(m: _Mean, prior: float | None, k: float) -> float | None:
    if prior is None:
        return m.total / m.n if m.n else None
    return (m.total + k * prior) / (m.n + k)


@dataclass
class RoundVPModel:
    shrink: float = 8.0
    by_round: dict = field(default_factory=lambda: defaultdict(_Mean))
    by_faction: dict = field(default_factory=lambda: defaultdict(_Mean))
    by_detail: dict = field(default_factory=lambda: defaultdict(_Mean))

    def fit(self, records: list[GameRecord]) -> "RoundVPModel":
        for r in records:
            p = r.packet
            for side, rounds, faction, mission in (
                ("A", r.round_vp_a, p.faction_a, p.mission_a),
                ("B", r.round_vp_b, p.faction_b, p.mission_b),
            ):
                if not rounds:
                    continue
                first = None if p.first_turn is None else p.first_turn == side
                for i, vp in enumerate(rounds):
                    if vp is None:
                        continue
                    self.by_round[i].add(vp)
                    self.by_faction[(faction, i)].add(vp)
                    self.by_detail[(faction, mission, first, i)].add(vp)
        return self

    def expected(self, faction: str, mission: str | None, first: bool | None, round_idx: int) -> float | None:
        g = _shrink(self.by_round[round_idx], None, 0)
        if g is None:
            return None
        f = _shrink(self.by_faction[(faction, round_idx)], g, self.shrink)
        return _shrink(self.by_detail[(faction, mission, first, round_idx)], f, self.shrink)


def threat_matrix(attackers: dict[str, list[Weapon]], targets: dict[str, Target], top: int = 5) -> list[ThreatEntry]:
    """Exact volley results for every attacker unit vs every target unit, best first."""
    rows = []
    for a_name, weapons in attackers.items():
        for t_name, tgt in targets.items():
            res = resolve_volley(weapons, tgt)
            rows.append(ThreatEntry(
                attacker=a_name, target=t_name,
                expected_damage=round(res.expected_damage, 3),
                p_destroy_unit=round(res.p_destroy_unit, 4),
                expected_models_destroyed=round(res.expected_models_destroyed, 3),
            ))
    rows.sort(key=lambda e: (e.p_destroy_unit, e.expected_damage), reverse=True)
    return rows[:top]


def build_outlook(
    packet: MatchPacket,
    vp_model: RoundVPModel | None,
    scoring: ScoringConfig = ScoringConfig(),
    mission_notes: dict[str, list[str]] | None = None,
    threats_a: list[ThreatEntry] | None = None,
    threats_b: list[ThreatEntry] | None = None,
) -> list[RoundOutlook]:
    mission_notes = mission_notes or {}
    first_a = None if packet.first_turn is None else packet.first_turn == "A"
    first_b = None if first_a is None else not first_a
    cum_a = cum_b = 0.0
    rounds: list[RoundOutlook] = []
    for i in range(scoring.rounds):
        ea = vp_model.expected(packet.faction_a, packet.mission_a, first_a, i) if vp_model else None
        eb = vp_model.expected(packet.faction_b, packet.mission_b, first_b, i) if vp_model else None
        goals_a: list[str] = []
        goals_b: list[str] = []
        notes: list[str] = []
        if i == 0:
            if packet.first_turn:
                first, second = (goals_a, goals_b) if packet.first_turn == "A" else (goals_b, goals_a)
                first.append("Going first: take tempo - stage scouts/infiltrators onto mid-board objectives and lock Midfield secondaries.")
                second.append("Going second: deny early scoring, hold units back from exposed lanes, keep reserves for the counter-punch.")
            else:
                notes.append("First turn unknown: tempo plans for both sides are conditional on the roll-off.")
        for goals, mission in ((goals_a, packet.mission_a), (goals_b, packet.mission_b)):
            for note in mission_notes.get(mission or "", [])[i:i + 1] if mission else []:
                if note.strip():
                    goals.append(f"{mission}: {note.strip()}")
        if ea is not None and eb is not None:
            cum_a += ea
            cum_b += eb
            for goals, cum, name in ((goals_a, cum_a, "A"), (goals_b, cum_b, "B")):
                if scoring.primary_cap:
                    goals.append(f"Scoring pace: ~{cum:.0f} total VP expected by end of round {i + 1} (primary cap {scoring.primary_cap}).")
        else:
            notes.append("Expected VP unavailable: no historical round-by-round scores for this matchup yet.")
        if i in (1, 2):  # mid-game is where trades decide primary control
            for goals, threats in ((goals_a, threats_a), (goals_b, threats_b)):
                for t in (threats or [])[:2]:
                    goals.append(
                        f"Priority trade: {t.attacker} into {t.target} (P(destroy)={t.p_destroy_unit:.0%}, "
                        f"exp. damage {t.expected_damage:.1f})."
                    )
        if i == scoring.rounds - 1:
            goals_a.append("Final round: count exact VP needed to cap primary; prioritise scoring actions over low-value kills.")
            goals_b.append("Final round: count exact VP needed to cap primary; prioritise scoring actions over low-value kills.")
        notes.append("Goals are heuristic guidance, not a validated optimal-play policy.")
        rounds.append(RoundOutlook(
            round=i + 1,
            expected_vp_a=None if ea is None else round(ea, 2),
            expected_vp_b=None if eb is None else round(eb, 2),
            goals_a=goals_a, goals_b=goals_b, notes=notes,
        ))
    return rounds
