"""Does player skill (Elo built from earlier Herald games) add to the worldwide matchup forecast?

usage: python tools/skill_check.py <herald_root> <meta_world_40k.json> [out.json]
Walk-forward from 2026-10-01: every game is predicted from earlier games only.
  world_matchup   the page's forecast (worldwide head-to-head shrunk toward faction rates)
  world_plus_elo  logit(world) + b * elo_diff, with b refit each day on earlier games only
Also reports the rating percentiles of players with 5+ games, used by the page's skill selector.
"""
import json, math, sys, datetime as dt
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from whpredict.importers.tabletop_herald import load_all  # noqa: E402
from whpredict.features import History, walk, FEATURE_NAMES  # noqa: E402
from whpredict.metrics import brier_per_game, accuracy_per_game, logloss_per_game, bootstrap_mean_diff  # noqa: E402

root, wpath = sys.argv[1], sys.argv[2]
W = json.loads(Path(wpath).read_text(encoding="utf-8"))["factions"]
norm = lambda s: "".join(c for c in s.lower().replace("’", "'") if c.isalnum())
WN = {norm(k): {**v, "name": k} for k, v in W.items()}
ALIAS = {"ultramarines": "spacemarines", "imperialfists": "spacemarines", "ironhands": "spacemarines", "ravenguard": "spacemarines", "salamanders": "spacemarines", "whitescars": "spacemarines"}
wf = lambda f: WN.get(norm(f)) or WN.get(ALIAS.get(norm(f), ""))
lg = lambda p: math.log(p / (1 - p)); sg = lambda x: 1 / (1 + math.exp(-x))
iE = FEATURE_NAMES.index("elo_diff")

games, _ = load_all(root)
games.sort(key=lambda g: (g.packet.date, g.packet.round or 0))
hist = History(); rows = list(walk(games, hist))
start = dt.date(2026, 10, 1)
recs = []  # (date, world logit, elo_diff, y in {1,0,None for draw}, both_known)
for g, f in rows:
    p = g.packet; a, b = wf(p.faction_a), wf(p.faction_b)
    if not (a and b and a["wr"] and b["wr"]): continue
    pf = sg(lg(a["wr"]) - lg(b["wr"])); h = next((x for x in a["matchups"] if norm(x["vs"]) == norm(b["name"])), None)
    pm = (h["wr"] * h["games"] + pf * 30) / (h["games"] + 30) if h and h["wr"] is not None and h["games"] else pf
    recs.append((p.date, lg(min(max(pm, 1e-3), 1 - 1e-3)), f[iE], 1 if g.winner == "A" else 0 if g.winner == "B" else None))

def fit_b(train):  # 1-D logistic with offset, Newton steps
    b = 0.0
    for _ in range(25):
        gsum = hsum = 0.0
        for _, off, x, y in train:
            if y is None: continue
            p = sg(off + b * x); gsum += (y - p) * x; hsum += p * (1 - p) * x * x
        if hsum <= 0: break
        b += gsum / hsum
    return b
P = {"world_matchup": [], "world_plus_elo": []}; Y = []; bs = []
dates = sorted({r[0] for r in recs if r[0] >= start})
draw = sum(1 for r in recs if r[3] is None) / len(recs)
for d in dates:
    tr = [r for r in recs if r[0] < d]
    if len(tr) < 300: continue
    b = fit_b(tr); bs.append(b)
    for r in (r for r in recs if r[0] == d):
        pw, pe = sg(r[1]), sg(r[1] + b * r[2])
        P["world_matchup"].append([pw * (1 - draw), (1 - pw) * (1 - draw), draw]); P["world_plus_elo"].append([pe * (1 - draw), (1 - pe) * (1 - draw), draw])
        Y.append("A" if r[3] == 1 else "B" if r[3] == 0 else "draw")
out = {"n": len(Y), "from": str(start), "b_last": round(bs[-1], 4), "b_range": [round(min(bs), 4), round(max(bs), 4)], "models": {}}
Bm = {}
for k, v in P.items():
    p = np.array(v); Bm[k] = brier_per_game(p, Y)
    out["models"][k] = {"brier": round(float(Bm[k].mean()), 4), "logloss": round(float(logloss_per_game(p, Y).mean()), 4), "accuracy": round(float(np.nanmean(accuracy_per_game(p, Y))), 4)}
out["comparison"] = {k: (round(v, 4) if isinstance(v, float) else v) for k, v in bootstrap_mean_diff(Bm["world_plus_elo"], Bm["world_matchup"], 4000).items()}
# rating percentiles among players with 5+ rated games (for the page's skill selector)
rated = [hist.ratings[p] for p in hist.ratings if hist.games_played.get(p, 0) >= 5]
out["rating_percentiles"] = {str(q): round(float(np.percentile(rated, q)), 1) for q in (10, 25, 50, 75, 90, 97)}
out["players_rated_5plus"] = len(rated)
print(json.dumps(out, indent=1))
if len(sys.argv) > 3: Path(sys.argv[3]).write_text(json.dumps(out, indent=1))
