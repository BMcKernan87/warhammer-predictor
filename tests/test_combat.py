import numpy as np
import pytest

from whpredict.combat import Target, Weapon, dice_pmf, resolve_volley, simulate_volley, unsaved_wounds_pmf


def test_dice_pmf():
    assert dice_pmf(3)[3] == 1
    d6 = dice_pmf("D6")
    assert np.isclose(d6.sum(), 1) and np.isclose(np.dot(np.arange(7), d6), 3.5)
    assert np.isclose(np.dot(np.arange(len(dice_pmf("2D6"))), dice_pmf("2D6")), 7)
    assert np.isclose(np.dot(np.arange(len(dice_pmf("D3+1"))), dice_pmf("D3+1")), 3)
    with pytest.raises(ValueError):
        dice_pmf("D8")


def test_single_attack_hand_computed():
    # BS3+, S4 vs T4 (wound 4+), AP0 vs 3+ save: 4/6 * 3/6 * 2/6
    w = Weapon("bolter", attacks=1, skill=3, strength=4, ap=0, damage=1)
    t = Target("marine", toughness=4, save=3, wounds=2)
    assert np.isclose(unsaved_wounds_pmf(w, t)[1], (4 / 6) * (3 / 6) * (2 / 6), atol=1e-12)


def test_zero_attacks_and_impossible_save():
    t = Target("x", toughness=4, save=6, wounds=1)
    w0 = Weapon("none", attacks=0, skill=3, strength=4, ap=0, damage=1)
    assert resolve_volley([w0], t).p_destroy_unit == 0
    # AP3 against 6+ save -> 9+ needed -> no save
    w = Weapon("ap", attacks=1, skill=None, strength=8, ap=3, damage=1)
    assert np.isclose(unsaved_wounds_pmf(w, t)[1], 5 / 6)  # torrent, wound on 2+


def test_invuln_used_when_better():
    w = Weapon("melta", attacks=1, skill=None, strength=16, ap=4, damage=1)
    t = Target("t", toughness=8, save=2, wounds=1, invuln=4)
    assert np.isclose(unsaved_wounds_pmf(w, t)[1], (5 / 6) * (3 / 6))


def test_reroll_ones_and_all():
    t = Target("t", toughness=4, save=7, wounds=1)
    base = dict(attacks=1, strength=4, ap=0, damage=1)
    p = lambda **kw: unsaved_wounds_pmf(Weapon("w", **base, **kw), t)[1]
    p_hit = 4 / 6
    assert np.isclose(p(skill=3, reroll_hits="ones"), (p_hit + (1 / 6) * p_hit) * 0.5)
    assert np.isclose(p(skill=3, reroll_hits="all"), (p_hit + (2 / 6) * p_hit) * 0.5)
    assert np.isclose(p(skill=3, twin_linked=True), p_hit * (0.5 + 0.5 * 0.5))


def test_overkill_is_lost():
    # Two guaranteed 6-damage wounds into two 3-wound models: each kills exactly one model
    w = Weapon("las", attacks=2, skill=None, strength=20, ap=6, damage=6)
    t = Target("t", toughness=1, save=7, wounds=3, models=3)
    r = resolve_volley([w], t)
    # wound on 2+ each: P(both wound)=25/36
    assert np.isclose(r.models_destroyed_pmf[2], 25 / 36)
    assert r.models_destroyed_pmf[3] == 0


def test_damage_carries_between_weapons():
    t = Target("t", toughness=1, save=7, wounds=4, models=1)
    hit2 = Weapon("a", attacks=1, skill=None, strength=20, ap=0, damage=2)
    # Each wounds on 2+; unit dies only if all 2 wounds succeed across the two weapons
    r = resolve_volley([hit2, hit2], t)
    assert np.isclose(r.p_destroy_unit, (5 / 6) ** 2)


@pytest.mark.parametrize("weapons,target", [
    ([Weapon("lethal-sus", attacks="D6", skill=3, strength=5, ap=1, damage="D3",
             lethal_hits=True, sustained_hits=1, reroll_hits="ones", models=3)],
     Target("custodian", toughness=6, save=2, wounds=3, models=3, invuln=4, fnp=6)),
    ([Weapon("heavy", attacks=2, skill=4, strength=9, ap=3, damage="D6+1", hit_mod=1),
      Weapon("small", attacks=6, skill=3, strength=4, ap=0, damage=1, twin_linked=True)],
     Target("vehicle", toughness=10, save=3, wounds=12, models=1, damage_reduction=1)),
])
def test_exact_matches_independent_simulation(weapons, target):
    exact = resolve_volley(weapons, target)
    sims = simulate_volley(weapons, target, n=20000, seed=1)
    for k in range(target.models + 1):
        observed = float(np.mean(sims == k))
        se = np.sqrt(max(exact.models_destroyed_pmf[k] * (1 - exact.models_destroyed_pmf[k]), 1e-6) / len(sims))
        assert abs(observed - exact.models_destroyed_pmf[k]) < 5 * se + 1e-3


def test_devastating_wounds_not_silently_approximated():
    w = Weapon("dev", attacks=1, skill=3, strength=4, ap=0, damage=1, devastating_wounds=True)
    with pytest.raises(NotImplementedError):
        resolve_volley([w], Target("t", toughness=4, save=3, wounds=1))


def test_distributions_normalised():
    w = Weapon("x", attacks="2D6", skill=4, strength=6, ap=1, damage="D3", sustained_hits=2)
    r = resolve_volley([w], Target("t", toughness=5, save=4, wounds=2, models=5, fnp=5))
    assert np.isclose(r.models_destroyed_pmf.sum(), 1) and np.isclose(r.wounds_lost_pmf.sum(), 1)
