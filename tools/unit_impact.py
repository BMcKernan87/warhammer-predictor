"""Which units do better or worse in real games once player skill and the army matchup are accounted for?

usage: python tools/unit_impact.py <herald_root> <herald_lists.json> <meta_world_40k.json> <out.json> [l2]

For every Herald game where both players' lists are known:
  logit P(A wins) = logit(worldwide matchup forecast) + b * Elo difference / 400 + sum_u w_u * (copies of u in A - copies in B)
Elo comes from earlier games only (whpredict.features.walk). Unit weights are L2-penalised (a normal prior with
sd = 1/sqrt(l2) on the log-odds scale), so rarely seen units stay near zero. Intervals are the approximate 90%
posterior range from the penalised Hessian. Effects are reported as win-percentage points for one copy, for an
otherwise even game. Draws are left out. Output keeps only unit names and counts (no players, no events).
"""
import json, math, re, sys
from collections import Counter, defaultdict
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from whpredict.importers.tabletop_herald import load_all  # noqa: E402
from whpredict.features import History, walk, FEATURE_NAMES  # noqa: E402

root, lists_path, world_path, out_path = sys.argv[1:5]
L2 = float(sys.argv[5]) if len(sys.argv) > 5 else 200.0
MIN_LISTS = 15
LISTS = json.loads(Path(lists_path).read_text(encoding="utf-8"))
W = json.loads(Path(world_path).read_text(encoding="utf-8"))["factions"]
norm = lambda s: "".join(c for c in s.lower().replace("’", "'") if c.isalnum())
WN = {norm(k): {**v, "name": k} for k, v in W.items()}
CHAPTERS = {"ultramarines", "imperialfists", "ironhands", "ravenguard", "salamanders", "whitescars", "bloodangels", "darkangels", "spacewolves", "blacktemplars", "deathwatch"}
wf = lambda f: WN.get(norm(f)) or (WN.get("spacemarines") if norm(f) in CHAPTERS else None)
lg = lambda p: math.log(p / (1 - p)); sg = lambda x: 1 / (1 + math.exp(-x))
iE = FEATURE_NAMES.index("elo_diff")

UNIT = re.compile(r"^\s*(?:[•◦\-]\s*)?([^\n•◦()]{2,60}?)\s*\((\d{1,4})\s*(?:Punkte|Points|pts)\)", re.M | re.I)
SKIP = re.compile(r"strike force|incursion|onslaught|detachment|kontingent|^\s*\d|points\)$", re.I)
def units(text):
    out = Counter()
    for m in UNIT.finditer(text or ""):
        n, p = m.group(1).strip(), int(m.group(2))
        if p >= 600 or p < 10 or SKIP.search(n): continue
        out[re.sub(r"\s+", " ", n)] += 1
    return out

games, _ = load_all(root)
games.sort(key=lambda g: (g.packet.date, g.packet.round or 0))
hist = History()
rows = []
for g, f in walk(games, hist):
    p = g.packet
    if g.winner not in ("A", "B"): continue
    ev = p.game_id.split("-")[1] if p.game_id.count("-") >= 2 else None
    la = LISTS.get(ev, {}).get(p.player_a.split(":", 1)[-1]); lb = LISTS.get(ev, {}).get(p.player_b.split(":", 1)[-1])
    a, b = wf(p.faction_a), wf(p.faction_b)
    if not (la and lb and a and b and a["wr"] and b["wr"]): continue
    pf = sg(lg(a["wr"]) - lg(b["wr"])); h = next((x for x in a["matchups"] if norm(x["vs"]) == norm(b["name"])), None)
    pm = (h["wr"] * h["games"] + pf * 30) / (h["games"] + 30) if h and h["wr"] is not None and h["games"] else pf
    ua = Counter({(p.faction_a, k): v for k, v in units(la).items()}); ub = Counter({(p.faction_b, k): v for k, v in units(lb).items()})
    rows.append((lg(min(max(pm, 1e-3), 1 - 1e-3)), f[iE], 1.0 if g.winner == "A" else 0.0, ua, ub))

lists_with = Counter()
for _, _, _, ua, ub in rows: lists_with.update(set(ua)); lists_with.update(set(ub))
vocab = [k for k, v in lists_with.items() if v >= MIN_LISTS]
col = {k: j + 1 for j, k in enumerate(vocab)}  # column 0 = Elo difference
X = np.zeros((len(rows), len(vocab) + 1)); off = np.zeros(len(rows)); y = np.zeros(len(rows))
for r, (o, e, yy, ua, ub) in enumerate(rows):
    off[r], y[r] = o, yy; X[r, 0] = e
    for k, v in ua.items():
        if k in col: X[r, col[k]] += min(v, 3)
    for k, v in ub.items():
        if k in col: X[r, col[k]] -= min(v, 3)
def fit(Xt, ot, yt, lam):
    pen = np.full(Xt.shape[1], lam); pen[0] = 1e-3  # Elo slope is fitted freely
    w = np.zeros(Xt.shape[1])
    for _ in range(60):
        p = 1 / (1 + np.exp(-(ot + Xt @ w))); g = Xt.T @ (p - yt) + pen * w
        H = (Xt * (p * (1 - p))[:, None]).T @ Xt + np.diag(pen); s = np.linalg.solve(H, g); w -= s
        if np.abs(s).max() < 1e-8: break
    return w, pen
# choose the penalty by 5-fold cross-validated log loss (unless one is given)
rng = np.random.default_rng(7); fold = rng.integers(0, 5, len(rows)); cv = {}
for lam in ([L2] if len(sys.argv) > 5 else [10, 30, 100, 300, 1000]):
    ll = 0.0
    for k in range(5):
        tr, te = fold != k, fold == k; wk, _ = fit(X[tr], off[tr], y[tr], lam)
        pk = np.clip(1 / (1 + np.exp(-(off[te] + X[te] @ wk))), 1e-6, 1 - 1e-6); ll -= np.sum(y[te] * np.log(pk) + (1 - y[te]) * np.log(1 - pk))
    cv[lam] = ll / len(rows)
L2 = min(cv, key=cv.get)
# baseline without units, for comparison
w0, _ = fit(X[:, :1], off, y, 1e-3); ll0 = 0.0
for k in range(5):
    tr, te = fold != k, fold == k; wk, _ = fit(X[tr][:, :1], off[tr], y[tr], 1e-3)
    pk = np.clip(1 / (1 + np.exp(-(off[te] + X[te][:, :1] @ wk))), 1e-6, 1 - 1e-6); ll0 -= np.sum(y[te] * np.log(pk) + (1 - y[te]) * np.log(1 - pk))
ll0 /= len(rows)
w, pen = fit(X, off, y, L2)
p = 1 / (1 + np.exp(-(off + X @ w)))
H = (X * (p * (1 - p))[:, None]).T @ X + np.diag(pen); sd = np.sqrt(np.diag(np.linalg.inv(H)))
pts = lambda x: round(100 * (sg(x) - 0.5), 1)
by_fac = defaultdict(dict)
for k in vocab:
    j = col[k]; fac, name = k
    by_fac[fac][name] = {"lists": lists_with[k], "pts": pts(w[j]), "lo": pts(w[j] - 1.645 * sd[j]), "hi": pts(w[j] + 1.645 * sd[j])}
clear = sum(1 for f in by_fac.values() for u in f.values() if u["lo"] > 0 or u["hi"] < 0)
out = {"method": "Penalised logistic regression on Tabletop Herald 11th-edition games with both lists: worldwide matchup forecast as offset, Elo difference from earlier games, unit copies A minus B. Effect = win-percentage points for one copy in an otherwise even game; lo/hi = approximate 90% range.",
       "games": len(rows), "units": len(vocab), "min_lists": MIN_LISTS, "l2": L2, "cv_logloss": {str(k): round(v, 5) for k, v in cv.items()}, "cv_logloss_without_units": round(ll0, 5), "elo_slope_per_400": round(float(w[0]), 3),
       "clear_effects": clear, "caveat": "Lists are chosen, not assigned: a unit that good players pick for strong lists can look better than it is even after the Elo adjustment, and a unit taken against particular opponents carries that matchup with it. Earlier testing found unit choices did not improve winner prediction overall; read single-unit effects as weak evidence.",
       "factions": {f: dict(sorted(u.items(), key=lambda kv: -kv[1]["pts"])) for f, u in sorted(by_fac.items())}}
Path(out_path).write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
print("games", len(rows), "units", len(vocab), "elo slope", round(float(w[0]), 3), "l2", L2, "cv", {k: round(v, 5) for k, v in cv.items()}, "no units", round(ll0, 5), "clear effects", clear)
