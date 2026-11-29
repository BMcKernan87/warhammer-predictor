"""Does worldwide data (Listhammer, since the Sep 30 dataslate, GTs + RTTs) predict real games?

usage: python tools/world_check.py <herald_root> <meta_world_40k.json> [out.json]
Predicts every Herald game from 2026-10-01 on (the worldwide window) with:
  base_rate      training draw rate, the rest split evenly
  army_only      the page's Herald model, refit walk-forward on earlier Herald games only
  world_faction  worldwide faction win rates (logit difference)
  world_matchup  worldwide head-to-head win rate, shrunk toward world_faction (k = 30 games)
  blend          average of army_only and world_matchup
Worldwide numbers come from BCP-run events that Listhammer tracks, so they share no games with Herald's German events.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from whpredict.importers.tabletop_herald import load_all  # noqa: E402
from whpredict.features import History, walk  # noqa: E402
from whpredict.models import army_model  # noqa: E402
from whpredict.metrics import brier_per_game, accuracy_per_game, logloss_per_game, bootstrap_mean_diff, onehot  # noqa: E402

root, wpath = sys.argv[1], sys.argv[2]
W = json.loads(Path(wpath).read_text(encoding="utf-8"))["factions"]
norm = lambda s: "".join(c for c in s.lower().replace("’", "'") if c.isalnum())
WN = {norm(k): {**v, "name": k} for k, v in W.items()}
ALIAS = {"ultramarines": "spacemarines", "imperialfists": "spacemarines", "ironhands": "spacemarines", "ravenguard": "spacemarines",
         "salamanders": "spacemarines", "whitescars": "spacemarines", "blacktemplars": "blacktemplars", "spacemarinesastartes": "spacemarines"}
def wf(f):
    k = norm(f); return WN.get(k) or WN.get(ALIAS.get(k, "")) or None
lg = lambda p: math.log(p / (1 - p)); sg = lambda x: 1 / (1 + math.exp(-x))

games, _ = load_all(root)
games.sort(key=lambda g: (g.packet.date, g.packet.round or 0))
hist = History(); rows = list(walk(games, hist))
X = np.array([f for _, f in rows]); y = [g.winner for g, _ in rows]
dates = np.array([g.packet.date for g, _ in rows])
cls = None
P = {k: [] for k in ("base_rate", "army_only", "world_faction", "world_matchup", "blend")}; Y = []; cov = {"faction": 0, "h2h": 0}
import datetime as dt
start = dt.date(2026, 10, 1)
for d in sorted(set(dates)):
    if d < start: continue
    tr = dates < d; te = np.where(dates == d)[0]
    if tr.sum() < 200: continue
    ytr = [y[i] for i in np.where(tr)[0]]
    m = army_model().fit(X[tr], ytr)
    pa = m.predict_proba(X[te])
    draw = ytr.count("draw") / len(ytr)
    for j, i in enumerate(te):
        g = rows[i][0].packet
        a, b = wf(g.faction_a), wf(g.faction_b)
        base = np.array([(1 - draw) / 2, (1 - draw) / 2, draw])
        if a and b and a["wr"] and b["wr"]:
            cov["faction"] += 1
            pf = sg(lg(a["wr"]) - lg(b["wr"]))
            h = next((x for x in a["matchups"] if norm(x["vs"]) == norm(b["name"])), None)
            pm = pf
            if h and h["wr"] is not None and h["games"]:
                cov["h2h"] += 1; k = 30
                pm = (h["wr"] * h["games"] + pf * k) / (h["games"] + k)
            f3 = np.array([pf * (1 - draw), (1 - pf) * (1 - draw), draw]); m3 = np.array([pm * (1 - draw), (1 - pm) * (1 - draw), draw])
        else:
            f3 = m3 = base
        P["base_rate"].append(base); P["army_only"].append(pa[j]); P["world_faction"].append(f3); P["world_matchup"].append(m3); P["blend"].append((pa[j] + m3) / 2)
        Y.append(y[i])
out = {"n": len(Y), "coverage": cov, "from": str(start), "models": {}, "comparisons": {}}
B = {}
for k, v in P.items():
    p = np.array(v); B[k] = brier_per_game(p, Y)
    out["models"][k] = {"brier": round(float(B[k].mean()), 4), "logloss": round(float(logloss_per_game(p, Y).mean()), 4), "accuracy": round(float(np.nanmean(accuracy_per_game(p, Y))), 4)}
for a, b in (("world_matchup", "base_rate"), ("world_matchup", "army_only"), ("world_faction", "base_rate"), ("blend", "army_only"), ("army_only", "base_rate"), ("world_matchup", "world_faction")):
    out["comparisons"][f"{a}_vs_{b}"] = {k: (round(v, 4) if isinstance(v, float) else v) for k, v in bootstrap_mean_diff(B[a], B[b], 4000).items()}
print(json.dumps(out, indent=1))
if len(sys.argv) > 3: Path(sys.argv[3]).write_text(json.dumps(out, indent=1))
