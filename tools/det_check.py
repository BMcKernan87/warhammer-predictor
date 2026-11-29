"""Does adding worldwide detachment-combination win rates to the worldwide matchup forecast predict German games better?
usage: python tools/det_check.py <herald_root> <meta_world_40k.json> <rules_dir> [k]"""
import json, math, sys, glob
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from whpredict.importers.tabletop_herald import load_all
from whpredict.metrics import brier_per_game, accuracy_per_game, bootstrap_mean_diff

root, wpath, rdir = sys.argv[1:4]; K = float(sys.argv[4]) if len(sys.argv) > 4 else 100
W = json.loads(Path(wpath).read_text())["factions"]
norm = lambda s: "".join(c for c in s.lower().replace("’", "'") if c.isalnum())
WN = {norm(k): {**v, "name": k} for k, v in W.items()}
CH = {"ultramarines","imperialfists","ironhands","ravenguard","salamanders","whitescars","crimsonfists"}
wf = lambda f: WN.get(norm(f)) or (WN.get("spacemarines") if norm(f) in CH else None)
names = sorted({d["name"] for p in glob.glob(f"{rdir}/*.json") for d in json.load(open(p)).get("detachments", [])}, key=len, reverse=True)
def split(det):
    out, rest = [], det or ""
    while rest:
        n = next((x for x in names if rest.replace("’", "'").startswith(x.replace("’", "'"))), None)
        if not n: return None
        out.append(n); rest = rest[len(n):].lstrip(" +,")
    return out
lg = lambda p: math.log(p / (1 - p)); sg = lambda x: 1 / (1 + math.exp(-x))
def det_shift(fw, det):
    parts = split(det)
    if not parts or not fw: return 0.0, False
    key = " ".join(sorted(parts))
    c = next((c for c in fw["combos"] if " ".join(sorted(c["detachments"].split("  "))) == key or norm(c["detachments"]) == norm(key)), None)
    if not c:  # combos are written as names joined by spaces in alphabetical order
        c = next((c for c in fw["combos"] if norm(c["detachments"]) == norm(" ".join(sorted(parts)))), None)
    if not c or not c["wr"] or not fw["wr"]: return 0.0, False
    n = (c["field"] or 0) * fw["games"]; w = n / (n + K)
    return w * (lg(min(.95, max(.05, c["wr"]))) - lg(fw["wr"])), True
games, _ = load_all(root)
import datetime as dt
draw = sum(g.winner == "draw" for g in games) / len(games)
P0, P1, Y, hit = [], [], [], 0
for g in games:
    p = g.packet
    if p.date < dt.date(2026, 10, 1): continue
    a, b = wf(p.faction_a), wf(p.faction_b)
    if not a or not b or not a["wr"] or not b["wr"]: continue
    pf = sg(lg(a["wr"]) - lg(b["wr"]))
    h = next((x for x in a["matchups"] if norm(x["vs"]) == norm(b["name"])), None)
    pm = (h["wr"] * h["games"] + pf * 30) / (h["games"] + 30) if h and h["wr"] is not None and h["games"] else pf
    if a["name"] == b["name"]: pm = .5
    da, ha = det_shift(a, p.detachment_a); db, hb = det_shift(b, p.detachment_b)
    hit += ha + hb
    pd = sg(lg(pm) + da - db)
    P0.append([pm * (1 - draw), (1 - pm) * (1 - draw), draw]); P1.append([pd * (1 - draw), (1 - pd) * (1 - draw), draw]); Y.append(g.winner)
P0, P1 = np.array(P0), np.array(P1)
b0, b1 = brier_per_game(P0, Y), brier_per_game(P1, Y)
print(json.dumps({"n": len(Y), "sides_with_detachment_data": hit, "of_sides": 2 * len(Y), "K": K,
  "matchup_only": {"brier": round(float(b0.mean()), 4), "acc": round(float(np.nanmean(accuracy_per_game(P0, Y))), 4)},
  "with_detachments": {"brier": round(float(b1.mean()), 4), "acc": round(float(np.nanmean(accuracy_per_game(P1, Y))), 4)},
  "diff": bootstrap_mean_diff(b1, b0, 4000)}, indent=1))
