from pathlib import Path

from whpredict.features import walk
from whpredict.importers.tabletop_herald import load_event

FIX = Path(__file__).parent / "fixtures" / "herald_mini"


def test_import_mini_event():
    games, rep = load_event(FIX)
    by_id = {g.packet.game_id: g for g in games}
    assert by_id["TH-TEST-R1-0-1"].winner == "A"
    assert by_id["TH-TEST-R1-2-3"].winner == "A"
    assert by_id["TH-TEST-R2-0-3"].winner == "A"
    # player 1 appears twice in round 2 -> both of its games dropped
    assert "TH-TEST-R2-1-2" not in by_id and rep.skipped_conflict == 2
    assert by_id["TH-TEST-R1-0-1"].packet.player_b == "th:b"
    assert by_id["TH-TEST-R1-0-1"].packet.detachment_a == "X"
    assert by_id["TH-TEST-R1-0-1"].packet.round == 1


def test_later_rounds_see_earlier_rounds_only():
    games, _ = load_event(FIX)
    feats = {r.packet.game_id: f for r, f in walk(games)}
    assert feats["TH-TEST-R1-0-1"][0] == 0          # no history in round 1
    assert feats["TH-TEST-R2-0-3"][0] != 0          # round 2 sees round 1 results


def test_event_record_feature():
    from whpredict.features import FEATURE_NAMES
    games, _ = load_event(FIX)
    feats = {r.packet.game_id: f for r, f in walk(games)}
    i = FEATURE_NAMES.index("event_record_diff")
    assert feats["TH-TEST-R1-0-1"][i] == 0
    # round 2: a is 1-0 (+0.5), d is 0-1 (-0.5) -> +1.0
    assert feats["TH-TEST-R2-0-3"][i] == 1.0
