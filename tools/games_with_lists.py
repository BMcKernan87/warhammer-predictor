"""Join Herald games with both players' army lists.
usage: python tools/games_with_lists.py <herald_root> <lists.json> <out.json>
lists.json: {event_id: {handle: list text}} collected from the logged-in Lists tab."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from whpredict.importers.tabletop_herald import load_all
root, lpath, out = sys.argv[1:4]
L = json.loads(Path(lpath).read_text(encoding="utf-8"))
games, _ = load_all(root)
rows, miss = [], 0
for g in games:
    p = g.packet
    ev = p.game_id.split("-")[1]
    ha, hb = p.player_a.split(":", 1)[1], p.player_b.split(":", 1)[1]
    la, lb = L.get(ev, {}).get(ha), L.get(ev, {}).get(hb)
    if not la or not lb: miss += 1; continue
    rows.append({"id": p.game_id, "date": str(p.date), "winner": g.winner, "fa": p.faction_a, "fb": p.faction_b, "la": la, "lb": lb})
Path(out).write_text(json.dumps(rows, ensure_ascii=False))
print(json.dumps({"games": len(games), "with_both_lists": len(rows), "missing": miss}))
