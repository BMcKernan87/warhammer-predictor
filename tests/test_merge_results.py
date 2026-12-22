"""tools/merge_results.py: adding events to the published counts gives the same page data as counting every game."""
import datetime as dt
import random
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import merge_results as M  # noqa: E402
from forecast_check import world  # noqa: E402
from whpredict.factions import matchup_matrix, raw_rates  # noqa: E402
from whpredict.features import build_history  # noqa: E402
from whpredict.schemas import GameRecord, MatchPacket  # noqa: E402


def games(n, seed, start):
    r, out = random.Random(seed), []
    for i in range(n):
        fa, fb = r.choice("ABCD"), r.choice("ABCD")
        out.append(GameRecord(packet=MatchPacket(game_id=f"TH-e{seed}{i // 20}-R1-{i}-x", date=start + dt.timedelta(days=i // 20), rules_snapshot="t",
                                                 player_a=f"a{i}", player_b=f"b{i}", faction_a=fa, faction_b=fb,
                                                 detachment_a=r.choice(["One", "Two", "OneTwo", "Rare" + str(i % 9)]), detachment_b=r.choice(["One", "Two", None])),
                              winner=r.choice(["A", "A", "B", "draw"])))
    return out


def page(gs):
    """The parts of tools/build_web_data.py's file that merge() updates."""
    h, dets = build_history(gs), defaultdict(dict)
    for f, d in list(h.detachment):
        dets[f][d] = round(h.detachment_logit(f, d) - h.faction_logit(f), 5)
    key = lambda p, s: (f"{p.faction_a} / {p.detachment_a}" if p.detachment_a else None) if s == "A" else (f"{p.faction_b} / {p.detachment_b}" if p.detachment_b else None)
    ci = lambda v: {"n": v["games"], "wr": round(v["win_rate"], 4), "lo": round(v["ci95"][0], 4), "hi": round(v["ci95"][1], 4)}
    return {"factions": {f: {**ci(v), "adj": .5} for f, v in raw_rates(gs).items()}, "h2h": {k: ci(v) for k, v in matchup_matrix(gs).items()},
            "flogit": {f: round(h.faction_logit(f), 5) for f in "ABCD"}, "dets": dict(dets),
            "detstats": {k: {"n": v["games"], "wr": round(v["win_rate"], 4)} for k, v in raw_rates(gs, key=key).items() if v["games"] >= 5},
            "model": {"classes": ["A", "B", "draw"], "coef": [[.5, .5], [-.5, -.5], [0, 0]], "intercept": [1, 1, -2]},
            "meta": {"games": len(gs), "events": 1, "through": str(max(g.packet.date for g in gs))}, "walk": {"n": 7}}


def test_merge_equals_counting_everything():
    old, new = games(400, 1, dt.date(2026, 10, 1)), games(100, 2, dt.date(2026, 12, 1))
    got, report = M.merge(page(old), new)
    want = page(old + new)
    assert got["factions"] == want["factions"] and got["h2h"] == want["h2h"] and got["detstats"] == want["detstats"]
    for f in "ABCD":
        assert abs(got["flogit"][f] - want["flogit"][f]) < 2e-5
        for d, v in want["dets"][f].items():
            assert abs(got["dets"][f][d] - v) < 1e-3 or report["detachments_left"], (f, d)
    assert got["model"] == want["model"] and got["walk"] == {"n": 7}          # not refitted
    assert got["meta"]["games"] == 500 and got["meta"]["model_through"] == page(old)["meta"]["through"] and got["meta"]["through"] == "2026-12-05"


def test_names_are_matched_across_the_two_site_layouts():
    assert M.detachment_name("Might / Lions / Solar Watch", {"LionsSolar WatchMight": 0}) == "LionsSolar WatchMight"
    assert M.detachment_name("New / Other", {"New": 0}) == "New / Other"
    known = {"Space Marines", "Ultramarines"}
    assert M.faction_name("Space Marines / Ultramarines", known) == "Ultramarines"
    assert M.faction_name("", known) == "Unknown"


def test_world_forecast_shrinks_the_head_to_head():
    W = {"a": {"name": "A", "wr": .6, "matchups": [{"vs": "B", "wr": .2, "games": 30}]}, "b": {"name": "B", "wr": .5, "matchups": []}}
    assert abs(world(W, "A", "B") - .4) < 1e-9
    assert world(W, "A", "C") is None


def test_unit_counts_add_and_loadouts_stay():
    from merge_unitfreq import merge
    old = {"source": "x, collected 2026-11-29: counts", "lists": 3, "factions": {"A": {"lists": 3, "units": {"U": 2}, "pairs": {"L": {"U": 1}}, "loadouts": {"U": 1}}}}
    new = {"lists": 2, "factions": {"A": {"lists": 1, "units": {"U": 1, "V": 1}, "pairs": {"L": {"V": 2}}, "loadouts": {"U": 9}}, "B": {"lists": 1, "units": {"Z": 1}}}}
    m = merge(old, new, "2026-12-20")
    assert m["lists"] == 5 and m["factions"]["A"]["units"] == {"U": 3, "V": 1} and m["factions"]["A"]["pairs"] == {"L": {"V": 2, "U": 1}}
    assert m["factions"]["A"]["loadouts"] == {"U": 1} and m["factions"]["B"]["units"] == {"Z": 1}
    assert "2026-11-29 to 2026-12-20" in m["source"] and "loadouts as of" in m["source"]
