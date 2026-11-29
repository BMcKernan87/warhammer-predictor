"""Do the specific units in a list predict results beyond the army matchup? Walk-forward, L2-penalised logistic regression
on (units in A's list minus units in B's list), with the worldwide matchup forecast as an offset.
usage: python tools/unit_presence.py <games_lists.json> <feats.csv> [l2] [out.json]"""
import csv, json, math, re, sys
from collections import Counter
import numpy as np
G = {g["id"]: g for g in json.load(open(sys.argv[1]))}
F = {r["id"]: r for r in csv.DictReader(open(sys.argv[2])) if not r["err"] and r["p_world"] and r["winner"] in ("A", "B")}
L2 = float(sys.argv[3]) if len(sys.argv) > 3 else 30.0
UNIT = re.compile(r"^([^\n•◦(]{2,60}?) \((\d{1,4})\s*(?:Punkte|Points|pts)\)", re.M)
SKIP = re.compile(r"strike force|incursion|onslaught|^\s*\d", re.I)
def units(t, fac):
    out = Counter()
    for m in UNIT.finditer(t):
        n, p = m.group(1).strip(), int(m.group(2))
        if p >= 600 or SKIP.search(n): continue
        out[f"{fac}|{n.lower()}"] += 1
    return out
rows = sorted((G[i]["date"], i) for i in F if i in G)
ua = [units(G[i]["la"], G[i]["fa"]) for _, i in rows]; ub = [units(G[i]["lb"], G[i]["fb"]) for _, i in rows]
cnt = Counter(); [cnt.update(set(a) | set(b)) for a, b in zip(ua, ub)]
vocab = {k: j for j, k in enumerate(k for k, v in cnt.items() if v >= 15)}
X = np.zeros((len(rows), len(vocab)))
for r, (a, b) in enumerate(zip(ua, ub)):
    for k, v in a.items():
        if k in vocab: X[r, vocab[k]] += min(v, 3)
    for k, v in b.items():
        if k in vocab: X[r, vocab[k]] -= min(v, 3)
lg = lambda p: math.log(p / (1 - p))
off = np.array([lg(min(.99, max(.01, float(F[i]["p_world"])))) for _, i in rows])
y = np.array([1.0 if F[i]["winner"] == "A" else 0.0 for _, i in rows]); dates = np.array([d for d, _ in rows])
def fit(Xt, ot, yt):
    w = np.zeros(Xt.shape[1])
    for _ in range(50):
        p = 1 / (1 + np.exp(-(ot + Xt @ w))); g = Xt.T @ (p - yt) + L2 * w
        H = (Xt * (p * (1 - p))[:, None]).T @ Xt + L2 * np.eye(len(w)); s = np.linalg.solve(H, g); w -= s
        if np.abs(s).max() < 1e-7: break
    return w
P0, P1, Y = [], [], []
ds = sorted(set(dates)); last = None
for d in ds:
    tr, te = dates < d, dates == d
    if tr.sum() < 400: continue
    w = fit(X[tr], off[tr], y[tr])
    for i in np.where(te)[0]:
        P0.append(1 / (1 + math.exp(-off[i]))); P1.append(1 / (1 + math.exp(-(off[i] + X[i] @ w)))); Y.append(y[i])
P0, P1, Y = map(np.array, (P0, P1, Y))
b0, b1 = (P0 - Y) ** 2, (P1 - Y) ** 2; d = b1 - b0
rng = np.random.default_rng(0); bs = [d[rng.integers(0, len(d), len(d))].mean() for _ in range(4000)]
w = fit(X, off, y); inv = {j: k for k, j in vocab.items()}
top = sorted(((float(w[j]), inv[j]) for j in range(len(w))), reverse=True)
out = {"l2": L2, "games": len(rows), "scored": len(Y), "units_in_vocab": len(vocab),
       "world": {"brier": round(float(b0.mean()), 4), "acc": round(float(((P0 >= .5) == (Y == 1)).mean()), 4)},
       "with_units": {"brier": round(float(b1.mean()), 4), "acc": round(float(((P1 >= .5) == (Y == 1)).mean()), 4)},
       "diff": {"mean": round(float(d.mean()), 5), "lo": round(float(np.percentile(bs, 2.5)), 5), "hi": round(float(np.percentile(bs, 97.5)), 5)},
       "strongest_positive": top[:12], "strongest_negative": top[-12:]}
print(json.dumps(out, indent=1))
if len(sys.argv) > 4: open(sys.argv[4], "w").write(json.dumps(out, indent=1))
