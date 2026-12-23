"""40K price rows keep the heading that says which copy, or which kind of army, pays them (made-up values)."""

from whpredict.rules_build import unit_points


def rows(*pairs):
    return [{"description": d, "cost": c} for d, c in pairs]


def test_copy_headings_stay_with_their_prices_and_repeats_are_dropped():
    out = unit_points(rows(
        ("YOUR 1ST TO 2ND UNITS COST", ""), ("YOUR 1ST TO 2ND UNITS COST", ""), ("5 models", "100"), ("5 models", "100"), ("10 models", "200"),
        ("YOUR 3RD+ UNIT COSTS", ""), ("5 models", "120"), ("10 models", "220"),
        ("YOUR 1ST TO 2ND UNITS COST", ""), ("5 models", "100"), ("WARGEAR OPTIONS", ""), ("per Lascannon", "10")))
    assert out == [
        {"models": "5 models", "cost": "100", "copies": "1-2"}, {"models": "10 models", "cost": "200", "copies": "1-2"},
        {"models": "5 models", "cost": "120", "copies": "3+"}, {"models": "10 models", "cost": "220", "copies": "3+"},
        {"models": "per Lascannon", "cost": "10"}]


def test_a_single_first_copy_and_plain_prices():
    assert [r.get("copies") for r in unit_points(rows(("YOUR 1ST UNIT COSTS", ""), ("1 model", "90"), ("YOUR 2ND+ UNIT COSTS", ""), ("1 model", "110")))] == ["1", "2+"]
    assert unit_points(rows(("YOUR UNIT COSTS", ""), ("1 model", "90"))) == [{"models": "1 model", "cost": "90"}]


def test_agents_prices_say_which_army_they_are_for():
    head = '<div class="dsHeaderAoI">%s</div>'
    out = unit_points(rows((head % "AGENTS OF THE IMPERIUM Detachment", ""), ("YOUR UNIT COSTS", ""), ("1 model", "90"),
                           (head % "Assigned Agent", ""), ("YOUR UNIT COSTS", ""), ("1 model", "100")))
    assert [(r["cost"], r["when"]) for r in out] == [("90", "AGENTS OF THE IMPERIUM Detachment"), ("100", "Assigned Agent")]
