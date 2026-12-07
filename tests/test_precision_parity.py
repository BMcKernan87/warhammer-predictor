"""Python parity for the page's Precision exposure (web/rules_in_play.js).

Precision lets the attacks pick the attached CHARACTER's allocation group, so the
character's death depends only on its own profile. Both kernels must match the
hand-computed fractions in tests/fixtures/rules_in_play/precision_cases.json.
"""

import json
from pathlib import Path

import numpy as np

from whpredict.combat import Target, Weapon, resolve_volley

CASES = json.loads((Path(__file__).parent / "fixtures/rules_in_play/precision_cases.json").read_text())["cases"]


def _frac(x):
    return x[0] / x[1]


def test_precision_character_kill_matches_hand_computed():
    assert len(CASES) >= 2
    for c in CASES:
        w, ch = c["weapon"], c["character"]
        weapon = Weapon("precision", attacks=w["attacks"], skill=w["skill"], strength=w["strength"],
                        ap=w["ap"], damage=w["damage"], models=w["firers"])
        target = Target("character", toughness=ch["toughness"], save=ch["save"], wounds=ch["wounds"],
                        models=1, invuln=ch["invuln"])
        r = resolve_volley([weapon], target)
        exp = c["expected"]
        assert np.isclose(r.p_destroy_unit, _frac(exp["p_character_dies"]), atol=1e-12), c["id"]
        lost = exp["character_wounds_lost"]
        assert len(r.wounds_lost_pmf) == len(lost)
        for k, f in enumerate(lost):
            assert np.isclose(r.wounds_lost_pmf[k], _frac(f), atol=1e-12), (c["id"], k)


def test_same_profile_bodyguard_after_character():
    # Identical defensive profile: the attached unit is one model sequence (character first).
    c = next(x for x in CASES if x["id"] == "same-profile-sequence")
    w, bg = c["weapon"], c["bodyguard"]
    weapon = Weapon("precision", attacks=w["attacks"], skill=w["skill"], strength=w["strength"],
                    ap=w["ap"], damage=w["damage"], models=w["firers"])
    # every unsaved wound does 2 damage: the W4 character takes two, then one W2 bodyguard dies per wound
    per_wound = resolve_volley([weapon], Target("w2", toughness=bg["toughness"], save=bg["save"], wounds=2, models=7))
    models = per_wound.models_destroyed_pmf
    after = [models[0] + models[1] + models[2], models[3], models[4]]
    for k, f in enumerate(c["expected"]["bodyguard_models_lost_after"]):
        assert np.isclose(after[k], _frac(f), atol=1e-12), k
