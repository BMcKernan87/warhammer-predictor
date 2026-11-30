"""Aggregate collected AoS tournament lists into per-army unit counts (no player or event data kept).

usage: python tools/unitfreq_aos.py <lists.json> <rules_dir/aos> <out.json>
<lists.json> is the compact form made in the browser by tools/herald_collect.js (aosEncode): {dict: [unit names as
written], ev: {event id: ["Faction|Formation#u,u*;u,..."]}} with regiments split by ";" and "*" marking Reinforced.
Output per army: lists, units (lists including the unit), reinforced (times the unit was reinforced, of times taken),
formations (lists per battle formation), pairs (regiment leader -> units in its regiment), leaderUses.
Orruk Warclans is kept as one army (Ironjawz + Kruleboyz warscrolls), as on the page.
"""
import glob
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

src, rules_dir, out = sys.argv[1:4]
norm = lambda s: re.sub(r"\s+", " ", re.sub(r"[^a-z0-9' ]+", " ", s.lower().replace("’", "'"))).strip()

units_by_fac, hero = {}, {}
for f in glob.glob(str(Path(rules_dir) / "*.json")):
    d = json.loads(Path(f).read_text(encoding="utf-8"))
    names = {norm(u["name"]): u["name"] for u in d["units"]}
    units_by_fac[d["faction"]] = names
    for u in d["units"]:
        hero[u["name"]] = "HERO" in (u.get("keywords") or [])
COMBINED = {"Orruk Warclans": ["Ironjawz", "Kruleboyz"]}
for k, parts in COMBINED.items():
    units_by_fac[k] = {n: v for p in parts for n, v in units_by_fac.get(p, {}).items()}
RENAME = {"Fyreslayers": "Khazalite Holds", "Disciplines of Tzeentch": "Disciples of Tzeentch", "Lumineth Realm-Lords": "Lumineth Realm-lords"}
fac_norm = {norm(k): k for k in units_by_fac}



def clean(raw):
    s = re.sub(r"^[-*]?\s*\d+\s*x\s+", "", raw.strip(), flags=re.I)          # "10x Blood Sisters", "- 20 x Cryptguard"
    s = re.sub(r"\s*[\[(](scourge of aqshy|soa|\d+ models?)[\])]\s*", " ", s, flags=re.I)  # "(Scourge of Aqshy)", "[SoA]"
    s = re.sub(r"^(soa|scourge of aqshy:?)\s+", "", s, flags=re.I)
    return s.strip()


UNMATCHED = Counter()


def match(names, raw):
    r = _match(names, raw) or _match(names, clean(raw)) or _fuzzy(names, clean(raw))
    if not r:
        UNMATCHED[raw] += 1
    return r


def _fuzzy(names, raw):
    """Unique datasheet whose words cover the written name or vice versa ("Kurnoth Hunters with Kurnoth Greatswords",
    "Infernal Cohort with Hashutite Spear", "Ogor Gluttons"); singular/plural folded."""
    st = lambda w: w[:-1] if w.endswith("s") and len(w) > 3 else w
    t = {st(w) for w in norm(raw).split()} - {"with", "the", "of", "and"}
    if len(t) < 1:
        return None
    hits = [v for k, v in names.items() if not k.startswith("scourge of")
            and ((lambda u: u and (u <= t or t <= u))({st(w) for w in k.split()} - {"with", "the", "of", "and"}))]
    return hits[0] if len(hits) == 1 else None


def _match(names, raw):
    n = norm(raw)
    if n in names:
        return names[n]
    m = re.match(r"scourge of \w+ (.+)$", n)  # "Scourge of Aqshy: Brutes" -> Brutes (the Scourge warscroll if it exists)
    if m and n in names:
        return names[n]
    if m and m.group(1) in names:
        return names[m.group(1)]
    return None


agg = defaultdict(lambda: {"lists": 0, "units": Counter(), "reinforced": Counter(), "taken": Counter(),
                           "formations": Counter(), "pairs": defaultdict(Counter), "leaderUses": Counter()})
skipped = Counter()
data = json.loads(Path(src).read_text(encoding="utf-8"))
D = data["dict"]
for ev, lists in data["ev"].items():
    for t in lists:
        head, _, body = t.partition("#")
        head = head.split("|")
        fac = RENAME.get(head[0].strip(), head[0].strip())
        fac = fac_norm.get(norm(fac))
        if not fac:
            skipped[head[0]] += 1
            continue
        names = units_by_fac[fac]
        regs = []
        for r in body.split(";"):
            cur = []
            for x in filter(None, r.split(",")):
                u = match(names, D[int(x.rstrip("*"))])
                if u:
                    cur.append({"u": u, "r": x.endswith("*")})
                else:
                    skipped["unmatched " + fac] += 1
            if cur:
                regs.append(cur)
        found = [x for r in regs for x in r]
        if len(found) < 3:
            skipped["unparsed " + fac] += 1
            continue
        o = agg[fac]
        o["lists"] += 1
        form = head[1].strip() if len(head) > 1 else None
        if form:
            o["formations"][form] += 1
        for u in {x["u"] for x in found}:
            o["units"][u] += 1
        for x in found:
            o["taken"][x["u"]] += 1
            o["reinforced"][x["u"]] += x["r"]
        for r in regs:
            if r and hero.get(r[0]["u"]):
                o["leaderUses"][r[0]["u"]] += 1
                for x in {y["u"] for y in r[1:]}:
                    o["pairs"][r[0]["u"]][x] += 1

res = {}
for fac, o in agg.items():
    res[fac] = {"lists": o["lists"], "units": dict(o["units"].most_common()),
                "reinforced": {u: [o["reinforced"][u], o["taken"][u]] for u in o["units"] if o["taken"][u] >= 3 and not hero.get(u)},
                "formations": dict(o["formations"].most_common()),
                "pairs": {h: dict(c.most_common(8)) for h, c in o["pairs"].items()},
                "leaderUses": dict(o["leaderUses"]), "loadouts": {}}
total = sum(v["lists"] for v in res.values())
Path(out).write_text(json.dumps({"source": "Tabletop Herald AoS event lists (General's Handbook 2026-27 season), collected "
                                 + Path(src).stem.split("_")[-1] + ": counts of units, reinforcement and regiment pairings only (no player or event data)",
                                 "lists": total, "factions": res}, ensure_ascii=False), encoding="utf-8")
print("top unmatched", UNMATCHED.most_common(10))
print("lists", total, "armies", len(res), "skipped", dict(skipped))
