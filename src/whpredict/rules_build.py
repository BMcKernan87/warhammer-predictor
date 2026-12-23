"""Compile Wahapedia data exports into compact per-faction rule files.

Input: data/rules/wahapedia/{wh40k11ed,aos4}/*.csv (pipe-delimited, UTF-8, from
https://wahapedia.ru/<game>/the-rules/data-export). Output: one JSON per faction
plus an index, for the coach page and the Python tools.

Data powered by Wahapedia.
"""

from __future__ import annotations

import csv
import hashlib
import html
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

csv.field_size_limit(sys.maxsize)
TAG = re.compile(r"<[^>]+>")


def clean(s: str | None) -> str:
    if not s:
        return ""
    s = re.sub(r"<br\s*/?>", "\n", s)
    s = TAG.sub("", s)
    s = html.unescape(s).replace(" ", " ")
    return re.sub(r"[ \t]+", " ", re.sub(r"\n\s*\n+", "\n", s)).strip()


def read(path: Path) -> list[dict]:
    with open(path, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f, delimiter="|"))
    return [{k: v for k, v in r.items() if k} for r in rows]


def group(rows, key):
    g = defaultdict(list)
    for r in rows:
        g[r[key]].append(r)
    return g


COPIES = re.compile(r"^YOUR (\d+)(?:ST|ND|RD|TH)(\+| TO (\d+)(?:ST|ND|RD|TH))? UNITS? COSTS?$", re.I)


def unit_points(rows: list[dict]) -> list[dict]:
    """A 40K datasheet's price rows, each with the heading it stands under. The export repeats a size at a second price for
    further copies ("YOUR 1ST TO 2ND UNITS COST", "YOUR 3RD+ UNIT COSTS") and for Agents of the Imperium taken by another
    army ("Assigned Agent"). copies is "1", "1-2" or "3+"; when is the Agents heading. Repeated rows are kept once."""
    out, copies, when = [], "", ""
    for c in rows:
        text, price = clean(c.get("description")), c.get("cost", "")
        if price:
            gear = text.lower().startswith("per ")
            row = {"models": text, "cost": price, **({"copies": copies} if copies and not gear else {}), **({"when": when} if when else {})}
            if row not in out:
                out.append(row)
        elif m := COPIES.match(text):
            copies = m[1] + ("+" if m[2] == "+" else f"-{m[3]}" if m[3] else "")
        elif "dsHeaderAoI" in (c.get("description") or ""):
            when, copies = text, ""
        elif text.upper() == "YOUR UNIT COSTS":
            copies = ""
    return out


def build_40k(src: Path) -> dict[str, dict]:
    R = lambda n: read(src / f"{n}.csv")
    factions = {f["id"]: f["name"] for f in R("Factions")}
    sources = {s["id"]: s for s in R("Source")}
    abilities = {a["id"]: a for a in R("Abilities")}
    models, wargear = group(R("Datasheets_models"), "datasheet_id"), group(R("Datasheets_wargear"), "datasheet_id")
    costs, dabil = group(R("Datasheets_models_cost"), "datasheet_id"), group(R("Datasheets_abilities"), "datasheet_id")
    kws, comp = group(R("Datasheets_keywords"), "datasheet_id"), group(R("Datasheets_unit_composition"), "datasheet_id")
    opts, leads = group(R("Datasheets_options"), "datasheet_id"), group(R("Datasheets_leader"), "leader_id")
    names = {}
    out = defaultdict(lambda: {"units": [], "detachments": [], "stratagems": [], "enhancements": []})
    for d in R("Datasheets"):
        names[d["id"]] = d["name"]
    for d in R("Datasheets"):
        if d.get("virtual") == "true":
            continue
        fid = d["faction_id"]
        unit = {
            "id": d["id"], "name": d["name"], "role": d.get("role", ""),
            "source": sources.get(d.get("source_id"), {}).get("name", ""),
            "keywords": sorted({k["keyword"] for k in kws.get(d["id"], []) if k["keyword"]}),
            "models": [{k: m[k] for k in ("name", "M", "T", "Sv", "inv_sv", "W", "Ld", "OC") if m.get(k)} for m in models.get(d["id"], [])],
            "weapons": [{"name": w["name"], "type": w.get("type", ""), "range": w.get("range", ""), "A": w.get("A", ""),
                         "skill": w.get("BS_WS", ""), "S": w.get("S", ""), "AP": w.get("AP", ""), "D": w.get("D", ""),
                         "abilities": clean(w.get("description"))} for w in wargear.get(d["id"], [])],
            "abilities": [],
            "composition": [clean(c.get("description")) for c in comp.get(d["id"], []) if c.get("description")],
            "loadout": clean(d.get("loadout")),
            "options": [clean(o.get("description")) for o in opts.get(d["id"], []) if o.get("description")],
            "points": unit_points(costs.get(d["id"], [])),
            "leads": sorted({names.get(l["attached_id"], "") for l in leads.get(d["id"], [])} - {""}),
            "damaged": clean(d.get("damaged_description")) if d.get("damaged_w") else "",
            "transport": clean(d.get("transport")),
        }
        for a in dabil.get(d["id"], []):
            base = abilities.get(a.get("ability_id") or "", {})
            name = a.get("name") or base.get("name", "")
            desc = clean(a.get("description") or base.get("description", ""))
            if a.get("type") == "Core":
                desc = ""  # core rules (Deep Strike, Deadly Demise...) are generic: name only
            entry = {"name": name + (f" {a['parameter']}" if a.get("parameter") else ""), "type": a.get("type", "")}
            if desc:
                entry["text"] = desc
            if name:
                unit["abilities"].append(entry)
        out[fid]["units"].append(unit)
    for det in R("Detachments"):
        out[det["faction_id"]]["detachments"].append({"id": det["id"], "name": det["name"], "force_disposition": det.get("force_disposition", ""),
                                                      "abilities": [], "summary": clean(det.get("legend"))})
        if det.get("dp"):
            out[det["faction_id"]]["detachments"][-1]["dp"] = det["dp"]
    det_by_id = {d["id"]: d for f in out.values() for d in f["detachments"]}
    for a in R("Detachment_abilities"):
        d = det_by_id.get(a.get("detachment_id"))
        if d:
            d["abilities"].append({"name": a["name"], "text": clean(a.get("description"))})
    for s in R("Stratagems"):
        if not s.get("faction_id") or not s.get("name"):
            continue
        out[s["faction_id"]]["stratagems"].append({"name": (s.get("name") or "").title(), "cp": s.get("cp_cost", ""), "type": s.get("type", ""),
                                                   "detachment": s.get("detachment", ""), "phase": s.get("phase", ""), "turn": s.get("turn", ""),
                                                   "text": clean(s.get("description"))})
    for e in R("Enhancements"):
        out[e["faction_id"]]["enhancements"].append({"name": e["name"], "cost": e.get("cost", ""), "detachment": e.get("detachment", ""),
                                                     "text": clean(e.get("description"))})
    return {fid: {"game": "40k", "faction": factions.get(fid, fid), "id": fid, **data} for fid, data in out.items() if fid in factions}


# AoS ability columns the compiler already maps. Any other non-empty column (the export carries, for example,
# casting or chanting values and timing details we have not mapped yet) is kept under "more", cleaned, so the
# page can read it once its meaning is checked against the export's own documentation.
AOS_ABILITY_KNOWN = {"warscroll_id", "faction_id", "id", "line", "name", "ability_phase", "ability_type", "description",
                     "type_name", "subtype_name", "points", "points_type"}


def cost(row: dict) -> dict:
    """The export's "points" column on an ability is a casting value (points_type Spell), a chanting value (Prayer),
    a command point cost (Command) or another resource (Fate, Blood tithe); points_type says which."""
    t, v = (row.get("points_type") or "").strip(), (row.get("points") or "").strip()
    if not v:
        return {}
    if t in ("Spell", "Prayer"):
        return {"cv": v, "cost_type": t}
    return {"cost": v, "cost_type": t} if t else {}


def more(row: dict) -> dict:
    out = {k: clean(v) for k, v in row.items() if k not in AOS_ABILITY_KNOWN and v not in (None, "")}
    return {k: v for k, v in out.items() if v}


def build_aos(src: Path) -> dict[str, dict]:
    R = lambda n: read(src / f"{n}.csv")
    factions = {f["id"]: f["name"] for f in R("Factions")}
    weapons, abil = group(R("Warscrolls_weapons"), "warscroll_id"), group(R("Warscrolls_abilities"), "warscroll_id")
    kws = group(R("Warscrolls_keywords"), "warscroll_id")
    out = defaultdict(lambda: {"units": [], "faction_rules": []})
    rows = R("Warscrolls")
    # A Regiment of Renown's points and abilities sit on one "virtual" row in its home faction; every other army that
    # may take it has an empty row with the same name. Each army's row gets the home row's points, abilities and home.
    ror = {w["name"]: w for w in rows if w.get("virtual") == "true" and w.get("role") == "Regiment of Renown"}
    have = {(w["faction_id"], w["name"]) for w in rows if w.get("virtual") != "true"}
    for w in list(rows):
        if w.get("virtual") == "true" and w.get("role") == "Regiment of Renown" and (w["faction_id"], w["name"]) not in have:
            rows.append({**w, "virtual": "false"})
    for w0 in rows:
        if w0.get("virtual") == "true":
            continue
        home = ror.get(w0["name"]) if w0.get("role") == "Regiment of Renown" else None
        w = {**w0, "id": home["id"], "Cost": home.get("Cost", "")} if home else w0
        out[w0["faction_id"]]["units"].append({
            **({"home": factions.get(home["faction_id"], home["faction_id"])} if home else {}),
            "name": w["name"], "role": w.get("role", ""),
            "keywords": sorted({k.get("keyword", "") for k in kws.get(w["id"], [])} - {""}),
            **({"params": p} if (p := {k["keyword"]: k["parameter"] for k in kws.get(w["id"], []) if k.get("keyword") and k.get("parameter")}) else {}),
            "stats": {k: w.get(k, "") for k in ("Move", "Save", "Control", "Health", "Ward", "UnitSize", "Cost")},
            "regiment_options": clean(w.get("regiment_options")), "notes": clean(w.get("notes")),
            "weapons": [{"name": x["name"], "type": x.get("type", ""), "range": x.get("Rng", ""), "A": x.get("Atk", ""), "hit": x.get("Hit", ""),
                         "wound": x.get("Wnd", ""), "rend": x.get("Rnd", ""), "D": x.get("Dmg", ""), "abilities": clean(x.get("abilities"))}
                        for x in weapons.get(w["id"], [])],
            "abilities": [{"name": a["name"], "phase": a.get("ability_phase", ""), "type": a.get("ability_type", ""),
                           "text": clean(a.get("description")), **cost(a), **({"more": m} if (m := more(a)) else {})} for a in abil.get(w["id"], [])],
        })
        if home:  # its own row keeps its own faction and keywords
            out[w0["faction_id"]]["units"][-1]["keywords"] = sorted({k.get("keyword", "") for k in kws.get(w0["id"], [])} - {""})
    for a in R("Faction_abilities"):
        if a.get("faction_id"):
            out[a["faction_id"]]["faction_rules"].append({
                "name": a.get("name", "").title(), "kind": clean(a.get("type_name", "")), "group": clean(a.get("subtype_name", "")),
                "phase": a.get("ability_phase", ""), "points": a.get("points", ""), **({"cost_type": t} if (t := (a.get("points_type") or "").strip()) else {}),
                "text": clean(a.get("description")),
                **({"more": m} if (m := more(a)) else {})})
    return {fid: {"game": "aos", "faction": factions.get(fid, fid), "id": fid, **data} for fid, data in out.items() if fid in factions}


def write(dest: Path, compiled: dict[str, dict], game: str, last_update: str) -> list[dict]:
    d = dest / game
    d.mkdir(parents=True, exist_ok=True)
    index = []
    for fid, data in sorted(compiled.items(), key=lambda kv: kv[1]["faction"]):
        if not data["units"]:
            continue
        payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        (d / f"{fid}.json").write_bytes(payload)
        index.append({"id": fid, "faction": data["faction"], "units": len(data["units"]), "sha256": hashlib.sha256(payload).hexdigest(),
                      "detachments": [x["name"] for x in data.get("detachments", [])]})
    return index


def main(src_root: str, dest: str) -> None:
    src, dst = Path(src_root), Path(dest)
    lu = lambda g: (src / g / "Last_update.csv").read_text(encoding="utf-8-sig").splitlines()[1].strip("|")
    idx = {"source": "Wahapedia data export (powered by Wahapedia)",
           "40k": {"edition": "11th", "last_update": lu("wh40k11ed"), "factions": write(dst, build_40k(src / "wh40k11ed"), "40k", lu("wh40k11ed"))},
           "aos": {"edition": "4th", "last_update": lu("aos4"), "factions": write(dst, build_aos(src / "aos4"), "aos", lu("aos4"))}}
    for game in ("40k", "aos"):
        hashes = [(f["id"], f["sha256"]) for f in idx[game]["factions"]]
        idx[game]["snapshot_sha256"] = hashlib.sha256(json.dumps(sorted(hashes), separators=(",", ":")).encode("utf-8")).hexdigest()
    idx["schema_version"] = 2
    idx["verification"] = "secondary-source export; official verification not implied"
    (dst / "index.json").write_text(json.dumps(idx, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"40k: {len(idx['40k']['factions'])} factions; aos: {len(idx['aos']['factions'])} factions")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
