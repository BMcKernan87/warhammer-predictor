"""How did the page's published forecasts do on events played after they were made?

usage: python tools/forecast_check.py <events_root> <data.json> <meta_world_game.json> [--since YYYY-MM-DD]
Scores, without refitting anything: the worldwide forecast (web/ground.js worldForecast: head-to-head win rate shrunk
toward the two armies' win rates, k = 30) and the German army model in data.json, against an even guess. Pass the data
file and the worldwide file as they were published before the events. Draws count in Brier, not in accuracy.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from merge_results import NOT_ARMIES, detachment_name, faction_name, forecast  # noqa: E402
from whpredict.importers.tabletop_herald import load_all  # noqa: E402

from whpredict.walkforward import favourite_bands  # noqa: E402

ALIAS = {k: "spacemarines" for k in ("ultramarines", "imperialfists", "ironhands", "ravenguard", "salamanders", "whitescars", "spacemarinesastartes")}
norm = lambda s: "".join(c for c in s.lower().replace("’", "'") if c.isalnum())
lg = lambda p: math.log(p / (1 - p))


def world(W, fa, fb, k=30):
    get = lambda f: W.get(norm(f)) or W.get(ALIAS.get(norm(f), ""))
    a, b = get(fa), get(fb)
    if not (a and b and 0 < (a.get("wr") or 0) < 1 and 0 < (b.get("wr") or 0) < 1):
        return None
    p = 1 / (1 + math.exp(-(lg(a["wr"]) - lg(b["wr"]))))
    h = next((x for x in a.get("matchups", []) if norm(x["vs"]) == norm(b["name"])), None)
    return (h["wr"] * h["games"] + p * k) / (h["games"] + k) if h and h.get("wr") is not None and h.get("games") else p


def main(root, data_path, world_path, since=None):
    data = json.loads(Path(data_path).read_text(encoding="utf-8"))
    W = {norm(k): {**v, "name": k} for k, v in json.loads(Path(world_path).read_text(encoding="utf-8"))["factions"].items()}
    known = set(data["factions"])
    rows = []
    for g in load_all(root)[0]:
        p = g.packet
        if (since and str(p.date) < since) or {p.faction_a, p.faction_b} & NOT_ARMIES:
            continue
        fa, fb = faction_name(p.faction_a, known), faction_name(p.faction_b, known)
        if fa == fb or "Unknown" in (fa, fb):
            continue
        pw = world(W, fa, fb)
        if pw is None:
            continue
        a, b, d = forecast(data, fa, detachment_name(p.detachment_a, data["dets"].get(fa, {})), fb, detachment_name(p.detachment_b, data["dets"].get(fb, {})))
        y = {"A": (1, 0, 0), "B": (0, 1, 0), "draw": (0, 0, 1)}[g.winner]
        rows.append({"y": y, "world": (pw * (1 - d), (1 - pw) * (1 - d), d), "german": (a, b, d), "even": ((1 - d) / 2, (1 - d) / 2, d)})
    out = {"games": len(rows), "decided": sum(r["y"][2] == 0 for r in rows)}
    rng = np.random.default_rng(1)
    brier = {k: np.array([sum((x - t) ** 2 for x, t in zip(r[k], r["y"])) for r in rows]) for k in ("world", "german", "even")}
    for k in ("world", "german"):
        decisive = [r for r in rows if r["y"][2] == 0 and abs(r[k][0] - r[k][1]) > 1e-9]
        hit = np.array([(r[k][0] > r[k][1]) == (r["y"][0] == 1) for r in decisive], dtype=float)
        confidence = np.array([max(r[k][:2]) / sum(r[k][:2]) for r in decisive])
        n, p = len(hit), hit.mean()
        half = 1.96 * math.sqrt(p * (1 - p) / n)
        diff = brier[k] - brier["even"]
        boot = [diff[rng.integers(0, len(diff), len(diff))].mean() for _ in range(4000)]
        out[k] = {"bands": favourite_bands(confidence, hit), "right": int(hit.sum()), "of": n, "accuracy": round(p, 3), "ci95": [round(p - half, 3), round(p + half, 3)], "brier": round(brier[k].mean(), 4),
                  "brier_vs_even": round(diff.mean(), 4), "brier_ci95": [round(float(np.quantile(boot, q)), 4) for q in (.025, .975)]}
    out["even_brier"] = round(brier["even"].mean(), 4)
    return out


if __name__ == "__main__":
    args = sys.argv[1:]
    since = args.pop(args.index("--since") + 1) if "--since" in args else None
    args = [a for a in args if a != "--since"]
    print(json.dumps(main(*args[:3], since=since), indent=1))
