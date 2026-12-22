"""Add the counts of newly collected lists to a published unit-frequency file.

usage: python tools/merge_unitfreq.py <published.json> <new.json> <collected YYYY-MM-DD> [out.json]
Both files come from tools/unitfreq.js (40K) or tools/unitfreq_aos.py. Every plain count is added. "loadouts" keeps only
each unit's commonest gear, so it can't be added exactly: the published one stays as it was and the source line says so.
"""
import json
import re
import sys
from pathlib import Path


def add(a, b):
    if isinstance(b, dict):
        out = dict(a or {})
        for k, v in b.items():
            out[k] = add(out.get(k), v)
        if out and all(isinstance(v, (int, float)) for v in out.values()):
            out = dict(sorted(out.items(), key=lambda kv: -kv[1]))
        return out
    if isinstance(b, list):  # [reinforced, taken]
        return [x + y for x, y in zip(a or [0] * len(b), b)]
    return (a or 0) + b


def merge(old, new, collected):
    fac = {}
    for f in dict.fromkeys([*old["factions"], *new["factions"]]):
        o, n = old["factions"].get(f, {}), new["factions"].get(f, {})
        keep = [k for k in {**o, **n} if k != "loadouts"]
        fac[f] = {k: add(o.get(k), n[k]) if k in n else o[k] for k in keep}
        if "loadouts" in o:
            fac[f]["loadouts"] = o["loadouts"]
    src = re.sub(r"collected (\d{4}-\d\d-\d\d)(?: to \d{4}-\d\d-\d\d)?", rf"collected \1 to {collected}", old["source"], count=1)
    if any("loadouts" in v for v in fac.values()) and "loadouts as of" not in src:
        src += "; loadouts as of the first collection"
    return {**old, "source": src, "lists": old["lists"] + new["lists"], "factions": fac}


if __name__ == "__main__":
    a, b, when = sys.argv[1:4]
    out = merge(json.loads(Path(a).read_text(encoding="utf-8")), json.loads(Path(b).read_text(encoding="utf-8")), when)
    Path(sys.argv[4] if len(sys.argv) > 4 else a).write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(out["lists"], "lists,", len(out["factions"]), "armies")
