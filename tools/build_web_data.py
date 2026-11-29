"""Build the Coach page's data file (army-only model, faction/detachment stats, walk-forward accuracy).

usage: python tools/build_web_data.py <herald_root> <out.json> [playbooks.json]
No player information is written: only faction and detachment statistics and model weights.
"""
import json
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from whpredict.factions import adjusted_strength, matchup_matrix, raw_rates  # noqa: E402
from whpredict.features import build_history  # noqa: E402
from whpredict.importers.tabletop_herald import load_all  # noqa: E402
from whpredict.models import army_model  # noqa: E402
from whpredict.features import walk  # noqa: E402
from whpredict import walkforward  # noqa: E402
import numpy as np  # noqa: E402

root, out = sys.argv[1:3]
games, reports = load_all(root)
games.sort(key=lambda g: (g.packet.date, g.packet.round or 0))
hist = build_history(games)

facs = sorted({g.packet.faction_a for g in games} | {g.packet.faction_b for g in games})
flogit = {f: round(hist.faction_logit(f), 5) for f in facs}
dets = defaultdict(dict)
for (f, d) in list(hist.detachment):
    dets[f][d] = round(hist.detachment_logit(f, d) - hist.faction_logit(f), 5)

raw = raw_rates(games)
adj = adjusted_strength(games)["factions"]
factions = {f: {"n": v["games"], "wr": round(v["win_rate"], 4), "lo": round(v["ci95"][0], 4), "hi": round(v["ci95"][1], 4),
                "adj": round(adj[f]["vs_average_army"], 4) if f in adj else None} for f, v in raw.items()}
detraw = raw_rates(games, key=lambda p, s: (f"{p.faction_a} / {p.detachment_a}" if p.detachment_a else None) if s == "A"
                   else (f"{p.faction_b} / {p.detachment_b}" if p.detachment_b else None))
detstats = {k: {"n": v["games"], "wr": round(v["win_rate"], 4)} for k, v in detraw.items() if v["games"] >= 5}
h2h = {k: {"n": v["games"], "wr": round(v["win_rate"], 4), "lo": round(v["ci95"][0], 4), "hi": round(v["ci95"][1], 4)}
       for k, v in matchup_matrix(games).items()}

X = np.array([f for _, f in walk(games)]); y = [g.winner for g in games]
m = army_model().fit(X, y)
lr = m.clf
cls = list(lr.classes_)
model = {"features": ["faction_diff", "detachment_diff"], "classes": cls,
         "coef": [[round(float(v), 4) for v in row] for row in lr.coef_], "intercept": [round(float(v), 4) for v in lr.intercept_]}

wf = walkforward.run(games, n_boot=2000)
walk_out = {"models": {k: {"accuracy": v["accuracy"], "brier": v["brier"]} for k, v in wf["models"].items()},
            "bands": wf["army_by_confidence"], "n": wf["n_scored"],
            "army_vs_base": wf["comparisons"]["army_only_vs_base_rate"]}
events = len({(g.packet.event) for g in games})
data = {"meta": {"games": len(games), "events": events, "through": str(max(g.packet.date for g in games))},
        "model": model, "flogit": flogit, "dets": dets, "factions": factions, "detstats": detstats, "h2h": h2h, "walk": walk_out}
if len(sys.argv) > 3:
    data["playbooks"] = json.loads(Path(sys.argv[3]).read_text(encoding="utf-8"))
Path(out).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(json.dumps({"games": len(games), "events": events, "walk": walk_out}, indent=1, default=str))
