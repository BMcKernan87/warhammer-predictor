"""Add newly collected Tabletop Herald events to the page's published counts.

usage: python tools/merge_results.py <new_events_root> <data.json> [out.json]

For a refresh where the earlier raw events are not to hand: the page data already holds every count a win rate needs, so
new games can be added to them exactly. Updated: faction, faction-v-faction and detachment win rates, the shrunk
logits the forecast reads, and the scope line. NOT refitted (they need every raw game): the model's coefficients, the
skill-adjusted strengths and the walk-forward accuracy; meta.model_through says how far those go. Also prints how the
forecast, as it stood before these games, did on them (not preregistered: a check, not an accuracy claim).

Exact because the published rates carry four decimals (faction scores are halves of a game, n < 5,000). A detachment
under 5 games has no published count; it is recovered from its shrunk logit, and left as it was if that is ambiguous.
"""
import json
import math
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from whpredict.factions import wilson  # noqa: E402
from whpredict.features import History, _logit_to_p, _shrunk_logit, _Tally  # noqa: E402
from whpredict.importers.tabletop_herald import load_all  # noqa: E402

H = History()
NOT_ARMIES = {"Dummy-Spieler", "Springer (Ringer)"}  # stand-ins, not opponents


def score(wr, n):
    return round(wr * n * 2) / 2


def faction_name(raw, known):
    """'' -> Unknown; 'Space Marines / Ultramarines' -> the most specific army the page knows."""
    parts = [p.strip() for p in raw.split(" / ") if p.strip()]
    if not parts:
        return "Unknown"
    if raw in known:
        return raw
    return next((p for p in reversed(parts) if p in known), parts[0])


def det_key(s):
    return re.sub(r"[^a-z0-9]", "", s.lower().replace("’", "'"))


def detachment_name(raw, known):
    """Herald wrote multi-detachment armies as 'AB' until November and 'A / B' since; match them in any order."""
    if not raw or raw in known:
        return raw
    parts = [det_key(p) for p in raw.split(" / ")]
    for k in known:
        rest = det_key(k)
        if len(rest) != sum(map(len, parts)):
            continue
        for p in sorted(parts, key=len, reverse=True):
            rest = rest.replace(p, "", 1)
        if not rest:
            return k
    return raw


def recover(logit, base_p):
    """(score, n) of a detachment with under 5 games from its shrunk logit, or None if two answers fit."""
    hits = [(s / 2, n) for n in range(1, 5) for s in range(2 * n + 1)
            if abs(_shrunk_logit(_Tally(s / 2, n), base_p, H.shrink_detachment) - logit) < 2e-5]
    return hits[0] if len(hits) == 1 else None


def forecast(data, fa, da, fb, db):
    """The page's own forecast (index.html features/predict): P(A), P(B), P(draw)."""
    m = data["model"]
    x = [data["flogit"].get(fa, 0) - data["flogit"].get(fb, 0),
         data["dets"].get(fa, {}).get(da, 0) - data["dets"].get(fb, {}).get(db, 0)]
    z = [i + sum(c * v for c, v in zip(cs, x)) for i, cs in zip(m["intercept"], m["coef"])]
    t = [math.exp(v) for v in z]
    p = dict(zip(m["classes"], (v / sum(t) for v in t)))
    return p["A"], p["B"], p.get("draw", 0)


def merge(data, games):
    known = set(data["factions"]) | set(data["flogit"])
    rows, dropped = [], 0
    for g in games:
        p = g.packet
        if {p.faction_a, p.faction_b} & NOT_ARMIES:
            dropped += 1
            continue
        fa, fb = faction_name(p.faction_a, known), faction_name(p.faction_b, known)
        rows.append((fa, detachment_name(p.detachment_a, data["dets"].get(fa, {})),
                     fb, detachment_name(p.detachment_b, data["dets"].get(fb, {})), {"A": 1.0, "B": 0.0, "draw": 0.5}[g.winner]))

    # how the forecast that was on the page did on these games
    check = {"games": 0, "right": 0}
    for fa, da, fb, db, s in rows:
        if s == .5 or fa == fb or "Unknown" in (fa, fb):
            continue
        a, b, _ = forecast(data, fa, da, fb, db)
        if abs(a - b) > 1e-9:
            check["games"] += 1
            check["right"] += (a > b) == (s == 1)

    old_logit = dict(data["flogit"])
    fac = {f: [score(v["wr"], v["n"]), v["n"]] for f, v in data["factions"].items()}
    h2h = {k: [score(v["wr"], v["n"]), v["n"]] for k, v in data["h2h"].items()}
    det, stuck = {}, set()
    for f, ds in data["dets"].items():
        for d, off in ds.items():
            st = data["detstats"].get(f"{f} / {d}")
            got = (score(st["wr"], st["n"]), st["n"]) if st else recover(old_logit[f] + off, _logit_to_p(old_logit[f]))
            if got:
                det[(f, d)] = list(got)
            else:
                stuck.add((f, d))

    def add(table, k, s):
        t = table.setdefault(k, [0.0, 0])
        t[0] += s
        t[1] += 1
    for fa, da, fb, db, s in rows:
        if fa == fb:
            continue  # mirror matches carry no faction signal
        for f, d, o, v in ((fa, da, fb, s), (fb, db, fa, 1 - s)):
            add(fac, f, v)
            add(h2h, f"{f} vs {o}", v)
            if d and (f, d) not in stuck:
                add(det, (f, d), v)

    out = dict(data)
    out["factions"] = {}
    for f, (s, n) in fac.items():
        lo, hi = wilson(s, n)
        out["factions"][f] = {"n": n, "wr": round(s / n, 4), "lo": round(lo, 4), "hi": round(hi, 4), "adj": data["factions"].get(f, {}).get("adj")}
    out["h2h"] = {}
    for k, (s, n) in h2h.items():
        lo, hi = wilson(s, n)
        out["h2h"][k] = {"n": n, "wr": round(s / n, 4), "lo": round(lo, 4), "hi": round(hi, 4)}
    out["flogit"] = {f: round(_shrunk_logit(_Tally(*fac[f]), .5, H.shrink_faction), 5) if f in fac else old_logit[f] for f in sorted(set(old_logit) | set(fac))}
    dets = defaultdict(dict)
    for (f, d), (s, n) in det.items():
        base = _shrunk_logit(_Tally(*fac[f]), .5, H.shrink_faction)
        dets[f][d] = round(_shrunk_logit(_Tally(s, n), _logit_to_p(base), H.shrink_detachment) - base, 5)
    for f, d in stuck:
        dets[f][d] = data["dets"][f][d]
    out["dets"] = dets
    out["detstats"] = {f"{f} / {d}": {"n": n, "wr": round(s / n, 4)} for (f, d), (s, n) in det.items() if n >= 5}
    m = data["meta"]
    out["meta"] = {**m, "games": m["games"] + len(rows), "events": m["events"] + len({g.packet.game_id.rsplit("-R", 1)[0] for g in games}),
                   "through": max(m["through"], *(str(g.packet.date) for g in games)), "model_through": m.get("model_through", m["through"])}
    return out, {"added": len(rows), "dropped": dropped, "detachments_left": len(stuck), "forecast_before": check}


if __name__ == "__main__":
    root, src = sys.argv[1:3]
    data = json.loads(Path(src).read_text(encoding="utf-8"))
    games, _ = load_all(root)
    last = data["meta"]["through"]
    late = [g for g in games if str(g.packet.date) <= last]
    if late and data["meta"].get("model_through"):
        sys.exit(f"{len(late)} games are dated {last} or earlier: they may be counted already.")
    out, report = merge(data, games)
    Path(sys.argv[3] if len(sys.argv) > 3 else src).write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(json.dumps({**report, **out["meta"]}, indent=1))
