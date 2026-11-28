"""Config-driven VP ledger.

Caps are configuration, not hard-coded rules. The 45-point primary cap matches
what the players track in the Art of War 11th-edition reports; set the
secondary cap from your rules snapshot (left as None = not enforced).
"""

from __future__ import annotations

from dataclasses import dataclass, field

from .schemas import MAX_ROUNDS


@dataclass(frozen=True)
class ScoringConfig:
    primary_cap: int | None = 45
    secondary_cap: int | None = None
    primary_cap_per_round: int | None = None
    rounds: int = MAX_ROUNDS


@dataclass
class SideLedger:
    config: ScoringConfig
    primary: list[int] = field(default_factory=list)
    secondary: list[int] = field(default_factory=list)

    def score_round(self, primary: int, secondary: int = 0) -> tuple[int, int]:
        """Record one round; returns VP actually awarded after caps."""
        if len(self.primary) >= self.config.rounds:
            raise ValueError("all rounds already scored")
        if primary < 0 or secondary < 0:
            raise ValueError("VP cannot be negative")
        p = primary
        if self.config.primary_cap_per_round is not None:
            p = min(p, self.config.primary_cap_per_round)
        if self.config.primary_cap is not None:
            p = min(p, self.config.primary_cap - self.primary_total)
        s = secondary
        if self.config.secondary_cap is not None:
            s = min(s, self.config.secondary_cap - self.secondary_total)
        self.primary.append(p)
        self.secondary.append(s)
        return p, s

    @property
    def primary_total(self) -> int:
        return sum(self.primary)

    @property
    def secondary_total(self) -> int:
        return sum(self.secondary)

    @property
    def total(self) -> int:
        return self.primary_total + self.secondary_total

    def primary_needed_per_round_to_cap(self) -> float | None:
        """Average primary per remaining round needed to reach the cap."""
        if self.config.primary_cap is None:
            return None
        remaining_rounds = self.config.rounds - len(self.primary)
        remaining = self.config.primary_cap - self.primary_total
        if remaining <= 0:
            return 0.0
        return remaining / remaining_rounds if remaining_rounds else float("inf")
