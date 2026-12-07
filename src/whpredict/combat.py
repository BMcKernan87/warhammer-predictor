"""Exact combat distributions.

Pipeline per weapon: attacks -> hit roll (crits, rerolls, Lethal/Sustained
Hits) -> wound roll (rerolls, Twin-linked) -> save (armour/invulnerable) ->
damage per unsaved wound (variable damage, damage reduction, Feel No Pain) ->
sequential allocation to models with overkill lost.

Everything is computed exactly by convolution and dynamic programming over the
target's state (models alive, wounds left on the model being damaged).
A volley chains several weapons through that state, so leftover damage on a
wounded model carries between weapons.

RULES NOTE: the wound threshold uses the S-vs-T table from 10th edition by
default (``default_wound_threshold``). Confirm it against your 11th-edition
rules snapshot; pass ``wound_threshold=`` to override. Devastating Wounds and
other unsupported abilities raise instead of being silently approximated.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field, replace
from typing import Callable, Literal

import numpy as np

Reroll = Literal["ones", "all"] | None

# ---------------------------------------------------------------- dice specs

_DICE = re.compile(r"^\s*(\d*)\s*[dD]\s*(3|6)\s*(?:\+\s*(\d+))?\s*$")


def dice_pmf(spec: int | str) -> np.ndarray:
    """PMF over integer values (index = value) for '3', 'D6', 'D3+1', '2D6'."""
    if isinstance(spec, int) or str(spec).strip().isdigit():
        v = int(spec)
        out = np.zeros(v + 1)
        out[v] = 1.0
        return out
    m = _DICE.match(str(spec))
    if not m:
        raise ValueError(f"unsupported dice spec {spec!r}")
    n, sides, plus = int(m.group(1) or 1), int(m.group(2)), int(m.group(3) or 0)
    one = np.zeros(sides + 1)
    one[1:] = 1.0 / sides
    pmf = np.array([1.0])
    for _ in range(n):
        pmf = np.convolve(pmf, one)
    return np.concatenate([np.zeros(plus), pmf])


# ---------------------------------------------------------------- profiles


@dataclass(frozen=True)
class Weapon:
    name: str
    attacks: int | str
    skill: int | None  # BS/WS target (e.g. 3 for 3+); None = Torrent (auto-hit)
    strength: int
    ap: int  # positive number: AP-2 -> 2
    damage: int | str
    hit_mod: int = 0
    wound_mod: int = 0
    reroll_hits: Reroll = None
    reroll_wounds: Reroll = None
    twin_linked: bool = False
    lethal_hits: bool = False
    sustained_hits: int = 0
    crit_hit_on: int = 6
    devastating_wounds: bool = False
    models: int = 1  # number of models firing this weapon


@dataclass(frozen=True)
class Target:
    name: str
    toughness: int
    save: int
    wounds: int  # per model
    models: int = 1
    invuln: int | None = None
    fnp: int | None = None
    damage_reduction: int = 0
    keywords: tuple[str, ...] = field(default_factory=tuple)


def default_wound_threshold(s: int, t: int) -> int:
    if s >= 2 * t:
        return 2
    if s > t:
        return 3
    if s == t:
        return 4
    if 2 * s <= t:
        return 6
    return 5


# ---------------------------------------------------------------- single rolls


def _roll_probs(target: int, mod: int, reroll: Reroll, crit_on: int = 6) -> tuple[float, float]:
    """Return (P(non-crit success), P(crit success)) for one D6 with reroll.

    Unmodified 1 always fails; an unmodified roll >= crit_on always succeeds
    and is a critical. Modifiers are capped at +/-1.
    """
    mod = max(-1, min(1, mod))
    crit = (7 - crit_on) / 6.0
    normal = sum(1 for face in range(2, crit_on) if face + mod >= target) / 6.0
    fail = 1.0 - crit - normal
    if reroll == "all":
        rr = fail
    elif reroll == "ones":
        rr = 1 / 6.0
    else:
        rr = 0.0
    return normal + rr * normal, crit + rr * crit


def _save_fail_prob(save: int, ap: int, invuln: int | None) -> float:
    need = save + ap
    if invuln is not None:
        need = min(need, invuln)
    need = max(need, 2)  # a natural 1 always fails
    if need > 6:
        return 1.0
    return (need - 1) / 6.0


def _binom_pmf(n: int, p: float) -> np.ndarray:
    from math import comb
    return np.array([comb(n, k) * p**k * (1 - p) ** (n - k) for k in range(n + 1)])


# ---------------------------------------------------------------- wounds


def unsaved_wounds_pmf(w: Weapon, t: Target,
                       wound_threshold: Callable[[int, int], int] = default_wound_threshold) -> np.ndarray:
    """PMF of the number of unsaved wounds from one weapon's full volley."""
    if w.devastating_wounds:
        raise NotImplementedError("Devastating Wounds is not supported yet; verify its 11th-edition wording first")

    p_wound_n, p_wound_c = _roll_probs(wound_threshold(w.strength, t.toughness), w.wound_mod,
                                       "all" if w.twin_linked else w.reroll_wounds)
    p_wound = p_wound_n + p_wound_c
    p_unsaved = _save_fail_prob(t.save, w.ap, t.invuln)
    p_rolled = p_wound * p_unsaved   # a hit that must roll to wound, ends unsaved
    p_auto = p_unsaved               # a lethal-hit auto-wound, ends unsaved

    # Per attack: outcomes of the hit roll
    if w.skill is None:  # Torrent: auto-hit, no crits
        per_attack = np.array([1 - p_rolled, p_rolled])
    else:
        p_hit_n, p_hit_c = _roll_probs(w.skill, w.hit_mod, w.reroll_hits, w.crit_hit_on)
        p_miss = 1 - p_hit_n - p_hit_c
        per_attack = np.zeros(2 + w.sustained_hits)
        per_attack[0] += p_miss
        per_attack[0] += p_hit_n * (1 - p_rolled)
        per_attack[1] += p_hit_n * p_rolled
        # Critical hit: the hit itself (auto-wound if Lethal) plus Sustained extra hits that roll to wound
        first = np.array([1 - p_auto, p_auto]) if w.lethal_hits else np.array([1 - p_rolled, p_rolled])
        crit_dist = np.convolve(first, _binom_pmf(w.sustained_hits, p_rolled))
        per_attack[: len(crit_dist)] += p_hit_c * crit_dist

    attacks_one_model = dice_pmf(w.attacks)
    attacks = np.array([1.0])
    for _ in range(w.models):
        attacks = np.convolve(attacks, attacks_one_model)

    out = np.zeros(1)
    power = np.array([1.0])
    for n, p_n in enumerate(attacks):
        if n > 0:
            power = np.convolve(power, per_attack)
        if p_n > 0:
            if len(out) < len(power):
                out = np.pad(out, (0, len(power) - len(out)))
            out[: len(power)] += p_n * power
    return out


# ---------------------------------------------------------------- allocation


def _damage_after_fnp(w: Weapon, t: Target) -> np.ndarray:
    """PMF of damage actually applied by one unsaved wound."""
    raw = dice_pmf(w.damage)
    out = np.zeros(len(raw))
    for d, p in enumerate(raw):
        if p == 0:
            continue
        d_eff = max(1, d - t.damage_reduction) if d > 0 else 0
        if t.fnp is None:
            out[d_eff] += p
        else:
            ignore = (7 - t.fnp) / 6.0
            for k, pk in enumerate(_binom_pmf(d_eff, 1 - ignore)):
                out[k] += p * pk
    return out


@dataclass
class CombatResult:
    target: str
    wounds_lost_pmf: np.ndarray
    models_destroyed_pmf: np.ndarray

    @property
    def expected_damage(self) -> float:
        return float(np.dot(np.arange(len(self.wounds_lost_pmf)), self.wounds_lost_pmf))

    @property
    def expected_models_destroyed(self) -> float:
        return float(np.dot(np.arange(len(self.models_destroyed_pmf)), self.models_destroyed_pmf))

    @property
    def p_destroy_unit(self) -> float:
        return float(self.models_destroyed_pmf[-1])

    def p_at_least_models(self, k: int) -> float:
        return float(self.models_destroyed_pmf[k:].sum())

    def p_at_least_wounds(self, k: int) -> float:
        return float(self.wounds_lost_pmf[k:].sum())

    def summary(self) -> dict:
        return {
            "target": self.target,
            "expected_damage": round(self.expected_damage, 4),
            "expected_models_destroyed": round(self.expected_models_destroyed, 4),
            "p_destroy_unit": round(self.p_destroy_unit, 4),
            "models_destroyed_pmf": [round(float(p), 6) for p in self.models_destroyed_pmf],
        }


def resolve_volley(weapons: list[Weapon], target: Target,
                   wound_threshold: Callable[[int, int], int] = default_wound_threshold) -> CombatResult:
    """Exact distribution after resolving weapons in order against one target unit."""
    W, M = target.wounds, target.models
    # state[dead, wounds_left_on_current]; dead == M is absorbing (unit destroyed)
    state = np.zeros((M + 1, W + 1))
    state[0, W] = 1.0
    for w in weapons:
        n_pmf = unsaved_wounds_pmf(w, target, wound_threshold)
        dmg = _damage_after_fnp(w, target)
        new = np.zeros_like(state)
        cur = state.copy()
        for n, p_n in enumerate(n_pmf):
            if n > 0:
                cur = _apply_one_wound(cur, dmg, W, M)
            if p_n > 1e-15:
                new += p_n * cur
        state = new
    wounds_lost = np.zeros(M * W + 1)
    models_dead = np.zeros(M + 1)
    for dead in range(M + 1):
        for left in range(W + 1):
            p = state[dead, left]
            if p == 0:
                continue
            lost = M * W if dead == M else dead * W + (W - left)
            wounds_lost[lost] += p
            models_dead[dead] += p
    return CombatResult(target.name, wounds_lost, models_dead)


def _apply_one_wound(state: np.ndarray, dmg: np.ndarray, W: int, M: int) -> np.ndarray:
    out = np.zeros_like(state)
    out[M] += state[M]  # destroyed stays destroyed
    for dead in range(M):
        for left in range(1, W + 1):
            p = state[dead, left]
            if p == 0:
                continue
            for d, pd in enumerate(dmg):
                if pd == 0:
                    continue
                rem = left - d
                if rem > 0:
                    out[dead, rem] += p * pd
                else:  # model destroyed, excess damage is lost
                    if dead + 1 == M:
                        out[M, 0] += p * pd
                    else:
                        out[dead + 1, W] += p * pd
    return out


def steps_to_destroy(w: Weapon, target: Target, per: str = "attack", max_steps: int = 6000,
                     tol: float = 1e-12) -> dict:
    """Expected attacks (per="attack") or full volleys (per="activation", using w.models firers) of one weapon
    needed to destroy a full-strength target, by the same exact chain as resolve_volley.

    E[N] = sum over k >= 0 of P(alive after k steps). Each step's outcome does not depend on the target's
    state, so (Wald's identity) the damage that gets through saves (before Feel No Pain) until it dies is E[N] * E[damage per step].
    Parity with web/calc.js toDestroy; shared fixture tests/fixtures/army_breakdown/durability_cases.json.
    """
    if per == "attack":
        w = replace(w, attacks=1, models=1)
    n_pmf = unsaved_wounds_pmf(w, target)
    dmg = _damage_after_fnp(w, target)
    raw = _damage_after_fnp(w, replace(target, fnp=None))  # effective wounds count damage before Feel No Pain
    per_step_damage = float(np.dot(np.arange(len(n_pmf)), n_pmf) * np.dot(np.arange(len(raw)), raw))
    if per_step_damage <= 0:
        return {"status": "impossible", "expected": float("inf")}
    W, M = target.wounds, target.models
    state = np.zeros((M + 1, W + 1))
    state[0, W] = 1.0
    expected, alive, steps = 0.0, 1.0, 0
    while alive > tol and steps < max_steps:
        expected += alive
        new = np.zeros_like(state)
        cur = state.copy()
        for n, p_n in enumerate(n_pmf):
            if n > 0:
                cur = _apply_one_wound(cur, dmg, W, M)
            if p_n > 1e-15:
                new += p_n * cur
        state = new
        steps += 1
        alive = 1.0 - float(state[M].sum())
    return {"status": "exact" if alive <= tol else "lower-bound", "expected": expected, "steps": steps,
            "per_step_damage": per_step_damage, "effective_wounds": expected * per_step_damage}


# ---------------------------------------------------------------- Monte Carlo (for validation)


def simulate_volley(weapons: list[Weapon], target: Target, n: int = 20000, seed: int = 0,
                    wound_threshold: Callable[[int, int], int] = default_wound_threshold) -> np.ndarray:
    """Independent dice-by-dice simulation; returns array of models destroyed per trial."""
    rng = np.random.default_rng(seed)
    d6 = lambda: int(rng.integers(1, 7))

    def roll(spec: int | str) -> int:
        pmf = dice_pmf(spec)
        return int(rng.choice(len(pmf), p=pmf))

    def test(need: int, mod: int, reroll: Reroll, crit_on: int = 6) -> tuple[bool, bool]:
        mod = max(-1, min(1, mod))
        r = d6()
        ok = r != 1 and (r >= crit_on or r + mod >= need)
        if not ok and (reroll == "all" or (reroll == "ones" and r == 1)):
            r = d6()
            ok = r != 1 and (r >= crit_on or r + mod >= need)
        return ok, ok and r >= crit_on

    out = np.zeros(n, dtype=int)
    for trial in range(n):
        dead, left = 0, target.wounds
        for w in weapons:
            nt = wound_threshold(w.strength, target.toughness)
            n_att = sum(roll(w.attacks) for _ in range(w.models))
            to_wound, auto = 0, 0
            for _ in range(n_att):
                if w.skill is None:
                    to_wound += 1
                    continue
                hit, crit = test(w.skill, w.hit_mod, w.reroll_hits, w.crit_hit_on)
                if not hit:
                    continue
                if crit and w.lethal_hits:
                    auto += 1
                else:
                    to_wound += 1
                if crit:
                    to_wound += w.sustained_hits
            wounds = auto + sum(test(nt, w.wound_mod, "all" if w.twin_linked else w.reroll_wounds)[0]
                                for _ in range(to_wound))
            sv = min(target.save + w.ap, target.invuln or 99)
            for _ in range(wounds):
                r = d6()
                if r != 1 and r >= max(sv, 2) and sv <= 6:
                    continue
                d = roll(w.damage)
                d = max(1, d - target.damage_reduction) if d > 0 else 0
                if target.fnp is not None:
                    d = sum(1 for _ in range(d) if d6() < target.fnp)
                if dead >= target.models:
                    continue
                left -= d
                if left <= 0:
                    dead += 1
                    left = target.wounds
        out[trial] = min(dead, target.models)
    return out
