import datetime as dt

import numpy as np

from whpredict import rank_test
from whpredict.schemas import GameRecord, MatchPacket
from whpredict.synthetic import generate


def test_snapshot_and_diff(tmp_path):
    p = tmp_path / "snap.txt"
    p.write_text("# comment\nEV1|a:10 b: c:100\n")
    s = rank_test.load_snapshot(p)
    assert s[("EV1", "th:b")] == rank_test.UNRANKED
    assert rank_test.rank_diff(s, "EV1", "th:a", "th:c") > 0       # better-ranked A favoured
    assert rank_test.rank_diff(s, "EV1", "th:a", "th:zz") is None  # not in snapshot


def test_run_recovers_rank_signal():
    hist = generate(300, seed=5)
    rng = np.random.default_rng(0)
    games, lines = [], []
    for e in range(6):
        ev = f"EV{e}"; ranks = {f"p{e}_{i}": int(rng.integers(1, 2000)) for i in range(16)}
        lines.append(ev + "|" + " ".join(f"{h}:{r}" for h, r in ranks.items()))
        hs = list(ranks)
        for g in range(24):
            a, b = rng.choice(hs, 2, replace=False)
            p_a = 1 / (1 + (ranks[a] / ranks[b]) ** 1.5)
            games.append(GameRecord(packet=MatchPacket(
                game_id=f"TH-{ev}-R1-{g}-x", date=dt.date(2027, 1, 1 + e), rules_snapshot="t",
                player_a=f"th:{a}", player_b=f"th:{b}", faction_a="F1", faction_b="F2", event=ev, round=1),
                winner="A" if rng.random() < p_a else "B"))
    snap = {}
    for line in lines:
        ev, rest = line.split("|")
        for it in rest.split():
            h, r = it.split(":"); snap[(ev, f"th:{h}")] = int(r)
    out = rank_test.run(hist, games, snap, n_boot=300)
    assert out["n_with_snapshot"] == len(games)
    assert out["models"]["rank_only"]["brier"] < out["models"]["elo_only"]["brier"]
    assert out["better_ranked_player_won"]["rate"] > 0.6
