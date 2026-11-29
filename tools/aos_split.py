"""Split a compact AoS Tabletop Herald collection (tools/aos_collect notes) into per-event folders.

usage: python tools/aos_split.py <raw.txt> <rules_dir/aos> <out_root>
Handles are stored only as salted SHA-256 prefixes (h + 8 hex). Herald's 'Orruk Warclans'
is split into Ironjawz/Kruleboyz/Bonesplitterz by battle formation; 'Disciplines of Tzeentch'
is renamed to the Wahapedia spelling.
"""
import glob
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from whpredict.importers.tabletop_herald import load_event  # noqa: E402

raw, rules, out = sys.argv[1:4]
form2fac = {}
for f in glob.glob(str(Path(rules) / "*.json")):
    d = json.loads(Path(f).read_text(encoding="utf-8"))
    for x in d["faction_rules"]:
        if x["kind"] == "Battle Formations":
            form2fac[x["group"].replace("’", "'").lower()] = d["faction"]
RENAME = {"Disciplines of Tzeentch": "Disciples of Tzeentch", "Lumineth Realm-Lords": "Lumineth Realm-lords"}


def norm_combo(c):
    if c == "Unknown":
        return "Unknown", ""
    fac, _, form = c.partition("~")
    fac = RENAME.get(fac, fac)
    if fac == "Orruk Warclans" and form:
        fac = form2fac.get(form.replace("’", "'").lower(), fac)
    return fac, form


lines = Path(raw).read_text(encoding="utf-8").splitlines()
DICT = json.loads(lines[0][5:])
events, cur = [], None
for ln in lines[1:]:
    if ln.startswith("#E "):
        eid, name, date = ln[3:].split("|")
        cur = {"eid": eid, "name": name, "date": date, "players": [], "rounds": []}
        events.append(cur)
    elif ln.startswith("R") and " N" in ln and "|" not in ln:
        cur["R"] = int(ln[1:].split()[0])
    elif ln.startswith("P "):
        _, r, *pairs = ln.split()
        if pairs:
            cur["rounds"].append(f"{r} " + " ".join(pairs))
    elif ln.strip():
        idx, h, c, res = ln.split("|")
        fac, form = norm_combo(DICT[int(c)])
        cur["players"].append(f"{idx}|h{h}|No Team~{fac}~{form}|{res}" if form else f"{idx}|h{h}|No Team~{fac}|{res}")

tot = 0
for e in events:
    d = Path(out) / e["eid"]
    d.mkdir(parents=True, exist_ok=True)
    (d / "players.txt").write_text("\n".join(e["players"]) + "\n", encoding="utf-8")
    (d / "rounds.txt").write_text("\n".join(e["rounds"]) + "\n", encoding="utf-8")
    (d / "meta.json").write_text(json.dumps({
        "event_id": e["eid"], "name": e["name"], "date": e["date"], "country": "DE", "game": "aos",
        "rounds": e["R"], "players": len(e["players"]), "ruleset": "AoS 4th edition, 2026-27 season (unverified battlescroll)",
        "url": f"https://www.tabletop-herald.com/en/age-of-sigmar/de/tournaments/{e['eid']}",
        "collected": "2026-11-28", "method": "rendered public pages via same-origin iframe, card-based parser; handles hashed",
    }, ensure_ascii=False) + "\n", encoding="utf-8")
    games, rep = load_event(d)
    tot += rep.games
    print(f"{e['date']} {e['name'][:34]:34} games {rep.games:4} conflict {rep.skipped_conflict} unknown {rep.skipped_unknown_player} nores {rep.skipped_no_result}")
print("total", tot)
