"""Write Tabletop Herald events collected in the browser (JSON array) as importer folders.

usage: python tools/herald_from_browser.py <collected.json> <root>   (root e.g. data/private/tabletop_herald)
Each item: {id, date, country, listing, name, players:[[handle, "team~faction~detachment", "WLD.."]], rounds:{r:[pairs]}}
Pairs look like "3-17" or "3-17:62-81" (battle points). Events without results are skipped.
"""
import json
import sys
from pathlib import Path

src, root = Path(sys.argv[1]), Path(sys.argv[2])
items = json.loads(src.read_text(encoding="utf-8"))
written = skipped = 0
for e in items:
    if e.get("skip") or not e.get("players") or not e.get("rounds"):
        skipped += 1
        continue
    rounds = {int(k): v for k, v in e["rounds"].items() if v}
    if not rounds:
        skipped += 1
        continue
    d = root / e["id"]
    d.mkdir(parents=True, exist_ok=True)
    name = (e.get("name") or "").strip() or e.get("listing", "")
    meta = {"event_id": e["id"], "name": name, "date": e["date"], "country": e.get("country", "DE"),
            "rounds": max(rounds), "players": len(e["players"]), "ruleset": "11th edition (Herald, Jul-Nov 2026)",
            "url": f"https://www.tabletop-herald.com/en/warhammer-40000/{e.get('country', 'de').lower()}/tournaments/{e['id']}",
            "collected": "2026-11-29", "method": "rendered public pages, card-based parser with battle points (browser, 2026-11-29)"}
    (d / "meta.json").write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
    (d / "players.txt").write_text("\n".join(f"{i}|{h}|{info}|{res}" for i, (h, info, res) in enumerate(e["players"])) + "\n", encoding="utf-8")
    (d / "rounds.txt").write_text("\n".join(f"{r} {' '.join(rounds[r])}" for r in sorted(rounds)) + "\n", encoding="utf-8")
    written += 1
print(json.dumps({"written": written, "skipped": skipped}))
