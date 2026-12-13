"""Pin two Ork melee results that Pip's coaching relies on, using the exact kernel.

Profiles are typed in by hand from the Wahapedia 40K export of 2026-12-11 (Orks
not yet updated there for the December balance changes). Assumptions, matching
the worked examples they check: full-strength units, all attacks reach melee,
no Ghazghkull aura, no defensive stratagem, no CP spent.
"""
import pytest

from whpredict.combat import Target, Weapon, resolve_volley

LAND_RAIDER = Target("Land Raider", toughness=12, save=2, wounds=16)
DOOMSDAY_ARK = Target("Doomsday Ark", toughness=9, save=3, wounds=14, invuln=4)
TERMINATORS = Target("Terminators", toughness=6, save=2, wounds=3, models=5, invuln=4)


def nazdreg_with_saws(saws: int) -> list[Weapon]:
    # Bully Boyz: Sustained Hits 1 for the Meganobz unit (Nazdreg leads it).
    # Riled up: Krumpin' Time gives the unit +1 to hit (no effect on Nazdreg's 2+).
    return [
        Weapon("Moonchewa", 5, 2, 12, 2, 3, twin_linked=True, sustained_hits=1),
        Weapon("Kustom Blasta X (melee)", 6, 2, 5, 1, 1, sustained_hits=1),
        Weapon("Twin Killsaws", 3 * saws, 4, 10, 2, 3, hit_mod=1, twin_linked=True, sustained_hits=1),
    ]


@pytest.mark.parametrize("target,expected", [
    (LAND_RAIDER, {2: 0.126, 3: 0.240, 5: 0.504}),
    (DOOMSDAY_ARK, {2: 0.525, 3: 0.725, 5: 0.929}),
])
def test_meganob_count_changes_one_activation_kill_chance(target, expected):
    for saws, p in expected.items():
        assert resolve_volley(nazdreg_with_saws(saws), target).p_destroy_unit == pytest.approx(p, abs=5e-4)


def test_brutal_but_kunnin_doubles_warboss_kills_on_terminators():
    # Charging Power Klaw (Might Is Right: +3 A, +2 S); leading Boyz in Green Tide
    # (Sustained Hits 1 for Boyz units, Lethal Hits on the charge vs non-Vehicle/Monster).
    def klaw(damage):
        return Weapon("Power Klaw", 9, 2, 14, 2, damage, lethal_hits=True, sustained_hits=1)
    with_enh = resolve_volley([klaw(3)], TERMINATORS).expected_models_destroyed
    without = resolve_volley([klaw(2)], TERMINATORS).expected_models_destroyed
    assert with_enh == pytest.approx(3.62, abs=5e-3)
    assert without == pytest.approx(1.69, abs=5e-3)
