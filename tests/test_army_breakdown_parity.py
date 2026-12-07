"""Python parity for the army breakdown's durability profile (web/calc.js toDestroy).

Expected attacks (or activations) to destroy a full-strength unit by the exact chain, checked against
hand-computed fractions in tests/fixtures/army_breakdown/durability_cases.json.
"""

import json
from pathlib import Path

import numpy as np
import pytest

from whpredict.combat import Target, Weapon, steps_to_destroy

CASES = json.loads((Path(__file__).parent / "fixtures/army_breakdown/durability_cases.json").read_text())["cases"]


def _frac(x):
    return x[0] / x[1]


@pytest.mark.parametrize("c", CASES, ids=[c["id"] for c in CASES])
def test_steps_to_destroy_matches_hand_computed(c):
    w, t = c["weapon"], c["target"]
    sus = 1 if "Sustained Hits 1" in w["abilities"] else 0
    weapon = Weapon("w", attacks=w["attacks"], skill=w["skill"], strength=w["strength"], ap=w["ap"],
                    damage=w["damage"], sustained_hits=sus, models=c.get("firers", 1))
    target = Target("t", toughness=t["toughness"], save=t["save"], wounds=t["wounds"], models=t["models"],
                    invuln=t["invuln"], fnp=t["fnp"])
    r = steps_to_destroy(weapon, target, per=c["per"])
    assert r["status"] == "exact"
    assert np.isclose(r["expected"], _frac(c["expected"]), rtol=1e-9), c["id"]
    assert np.isclose(r["effective_wounds"], _frac(c["effective_wounds"]), rtol=1e-9), c["id"]
