"""AoS compiler keeps unmapped ability columns under "more" (synthetic export, made up for the test)."""
from pathlib import Path

from whpredict.rules_build import build_aos


def write(d: Path, name: str, header: list[str], rows: list[list[str]]) -> None:
    (d / f"{name}.csv").write_text("|".join(header) + "|\n" + "".join("|".join(r) + "|\n" for r in rows), encoding="utf-8")


def test_unmapped_ability_columns_are_kept(tmp_path: Path) -> None:
    write(tmp_path, "Factions", ["id", "name"], [["TS", "Testers"]])
    write(tmp_path, "Warscrolls", ["id", "faction_id", "name", "role", "Move", "Save", "Control", "Health", "Ward", "UnitSize", "Cost", "virtual"],
          [["w1", "TS", "Test Wizard", "Hero", '6"', "5+", "2", "5", "", "1", "120", "false"]])
    write(tmp_path, "Warscrolls_weapons", ["warscroll_id", "name", "type", "Rng", "Atk", "Hit", "Wnd", "Rnd", "Dmg", "abilities"], [])
    write(tmp_path, "Warscrolls_keywords", ["warscroll_id", "keyword"], [["w1", "WIZARD"]])
    write(tmp_path, "Warscrolls_abilities", ["warscroll_id", "line", "name", "ability_phase", "ability_type", "description", "casting_value", "timing", "empty"],
          [["w1", "1", "Bolt", "Hero Phase", "Offensive", "Effect: <b>Inflict</b> D3 mortal damage.", "7", "Your Hero Phase", ""],
           ["w1", "2", "Stand", "Combat Phase", "Defensive", "Effect: Ward 6+.", "", "", ""]])
    write(tmp_path, "Faction_abilities", ["faction_id", "name", "type_name", "subtype_name", "ability_phase", "points", "description", "frequency"],
          [["TS", "big bolt", "Spell Lore", "Lore of Tests", "Hero Phase", "6", "Effect: Boom.", "Once Per Turn"]])
    out = build_aos(tmp_path)["TS"]
    bolt, stand = out["units"][0]["abilities"]
    assert bolt["more"] == {"casting_value": "7", "timing": "Your Hero Phase"}
    assert bolt["text"] == "Effect: Inflict D3 mortal damage."
    assert "more" not in stand
    assert out["faction_rules"][0]["more"] == {"frequency": "Once Per Turn"}
    assert out["faction_rules"][0]["name"] == "Big Bolt"


def test_casting_values_and_keyword_parameters(tmp_path: Path) -> None:
    """The export's column names (points_type/points, keyword parameter) as in the 2026-12-20 export; values made up."""
    write(tmp_path, "Factions", ["id", "name"], [["TS", "Testers"]])
    write(tmp_path, "Warscrolls", ["id", "faction_id", "name", "role", "Move", "Save", "Control", "Health", "Ward", "UnitSize", "Cost", "virtual"],
          [["w1", "TS", "Test Wizard", "Hero", '6"', "5+", "2", "5", "", "1", "120", "false"]])
    write(tmp_path, "Warscrolls_weapons", ["warscroll_id", "name", "type", "Rng", "Atk", "Hit", "Wnd", "Rnd", "Dmg", "abilities"], [])
    write(tmp_path, "Warscrolls_keywords", ["warscroll_id", "keyword", "is_faction_keyword", "parameter"],
          [["w1", "WIZARD", "false", "2"], ["w1", "HERO", "false", ""]])
    write(tmp_path, "Warscrolls_abilities", ["warscroll_id", "line", "name", "ability_phase", "ability_type", "description", "points_type", "points"],
          [["w1", "1", "Bolt", "Hero Phase", "Offensive", "Boom.", "Spell", "7"],
           ["w1", "2", "Shout", "Any Phase", "Command", "Go.", "Command", "1"],
           ["w1", "3", "Stand", "Combat Phase", "Defensive", "Ward 6+.", "", ""]])
    write(tmp_path, "Faction_abilities", ["faction_id", "name", "type_name", "subtype_name", "ability_phase", "points_type", "points", "description"],
          [["TS", "hymn", "Prayer Lore", "Hymns", "Hero Phase", "Prayer", "4", "Answered."]])
    out = build_aos(tmp_path)["TS"]
    u = out["units"][0]
    assert u["params"] == {"WIZARD": "2"}
    bolt, shout, stand = u["abilities"]
    assert (bolt["cv"], bolt["cost_type"]) == ("7", "Spell") and "more" not in bolt
    assert (shout["cost"], shout["cost_type"]) == ("1", "Command") and "cv" not in shout
    assert "cv" not in stand and "cost_type" not in stand
    assert out["faction_rules"][0]["points"] == "4" and out["faction_rules"][0]["cost_type"] == "Prayer"


def test_regiment_of_renown_points_come_from_its_home_row(tmp_path: Path) -> None:
    """A Regiment of Renown's points and abilities sit on its home faction's virtual row (2026-12-20 export shape; names made up)."""
    write(tmp_path, "Factions", ["id", "name"], [["TS", "Testers"], ["OT", "Others"]])
    write(tmp_path, "Warscrolls", ["id", "faction_id", "name", "role", "Move", "Save", "Control", "Health", "Ward", "UnitSize", "Cost", "virtual"],
          [["r1", "TS", "Test Riders", "Regiment of Renown", "", "", "", "", "", "", "300", "true"],
           ["r2", "OT", "Test Riders", "Regiment of Renown", "", "", "", "", "", "", "", "false"],
           ["w1", "OT", "Other Unit", "Infantry", '5"', "4+", "1", "1", "", "10", "100", "false"]])
    write(tmp_path, "Warscrolls_weapons", ["warscroll_id", "name", "type", "Rng", "Atk", "Hit", "Wnd", "Rnd", "Dmg", "abilities"], [])
    write(tmp_path, "Warscrolls_keywords", ["warscroll_id", "keyword"], [])
    write(tmp_path, "Warscrolls_abilities", ["warscroll_id", "line", "name", "ability_phase", "ability_type", "description"],
          [["r1", "1", "Ride Hard", "Charge Phase", "Offensive", "Effect: Charge."]])
    write(tmp_path, "Faction_abilities", ["faction_id", "name", "type_name", "subtype_name", "ability_phase", "points", "description"], [])
    out = build_aos(tmp_path)
    for fid in ("TS", "OT"):
        r = next(u for u in out[fid]["units"] if u["name"] == "Test Riders")
        assert r["stats"]["Cost"] == "300" and r["home"] == "Testers" and r["abilities"][0]["name"] == "Ride Hard"
    assert next(u for u in out["OT"]["units"] if u["name"] == "Other Unit")["stats"]["Cost"] == "100"
