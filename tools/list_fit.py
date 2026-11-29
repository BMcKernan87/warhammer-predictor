"""Fit and test list-composition features on real games.

usage: python tools/list_fit.py <games_with_features.csv> [out.json]
Input rows (one per game, exported from the page's measurement code run over Herald events with lists):
  date, winner (A/B/draw), p_world (worldwide matchup forecast for A, decisive games), f_eff, f_ans, f_oc   (A minus B features)
Fits logit(p) = logit(p_world) + b_eff*f_eff + b_ans*f_ans + b_oc*f_oc on games before each date (walk-forward),
and compares Brier and accuracy with the worldwide forecast alone and with the page's hand-set weights.
"""
import csv, json, math, sys
from collections import defaultdict
import numpy as np

rows = [r for r in csv.DictReader(open(sys.argv[1])) if r["winner"] in ("A", "B") and not r.get("err") and r.get("p_world")]
rows.sort(key=lambda r: r["date"])
lg = lambda p: math.log(p / (1 - p))
X = np.array([[float(r["f_eff"]), float(r["f_ans"]), float(r["f_oc"])] for r in rows])
off = np.array([lg(min(.99, max(.01, float(r["p_world"])))) for r in rows])
y = np.array([1.0 if r["winner"] == "A" else 0.0 for r in rows])
dates = np.array([r["date"] for r in rows])
HAND = np.array([0.012, 0.6, 0.15])

def fit(Xt, ot, yt, l2=1.0, iters=200):
    w = np.zeros(Xt.shape[1])
    for _ in range(iters):  # Newton steps on penalised logistic loss with fixed offset
        z = ot + Xt @ w; p = 1 / (1 + np.exp(-z))
        g = Xt.T @ (p - yt) + l2 * w; H = (Xt * (p * (1 - p))[:, None]).T @ Xt + l2 * np.eye(len(w))
        step = np.linalg.solve(H, g); w -= step
        if np.abs(step).max() < 1e-8: break
    return w

P = defaultdict(list); Y = []
for d in sorted(set(dates)):
    tr, te = dates < d, dates == d
    if tr.sum() < 300: continue
    # standardise on training data
    mu, sd = X[tr].mean(0), X[tr].std(0) + 1e-9
    w = fit((X[tr] - mu) / sd, off[tr], y[tr])
    for i in np.where(te)[0]:
        z0 = off[i]; zf = z0 + ((X[i] - mu) / sd) @ w; zh = z0 + max(-0.45, min(0.45, X[i] @ HAND))
        for k, z in (("world", z0), ("fitted", zf), ("hand", zh)): P[k].append(1 / (1 + math.exp(-z)))
        Y.append(y[i])
Y = np.array(Y)
out = {"n_scored": len(Y), "n_total": len(rows), "models": {}}
B = {}
for k, v in P.items():
    p = np.array(v); B[k] = (p - Y) ** 2
    out["models"][k] = {"brier_binary": round(float(B[k].mean()), 4), "accuracy": round(float(((p >= .5) == (Y == 1)).mean()), 4)}
rng = np.random.default_rng(0)
for a in ("fitted", "hand"):
    d = B[a] - B["world"]; bs = [d[rng.integers(0, len(d), len(d))].mean() for _ in range(4000)]
    out[f"{a}_vs_world"] = {"mean": round(float(d.mean()), 5), "lo": round(float(np.percentile(bs, 2.5)), 5), "hi": round(float(np.percentile(bs, 97.5)), 5)}
mu, sd = X.mean(0), X.std(0) + 1e-9
wall = fit((X - mu) / sd, off, y)
out["weights_all_games"] = {"per_unit": dict(zip(["eff", "ans", "oc"], [round(float(v), 4) for v in wall / sd])), "standardised": [round(float(v), 4) for v in wall]}
print(json.dumps(out, indent=1))
if len(sys.argv) > 2: open(sys.argv[2], "w").write(json.dumps(out, indent=1))
