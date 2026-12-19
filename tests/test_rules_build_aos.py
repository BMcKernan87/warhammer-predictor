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
