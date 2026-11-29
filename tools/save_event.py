"""Save one collected Tabletop Herald event and verify it imports cleanly.

usage: python tools/save_event.py <root> <event_id> <name> <YYYY-MM-DD> <rounds> <players> <bundle.txt>

bundle.txt holds the rankings() output, a line '---', then one pairings() line per round.
Handles that look like email addresses are replaced with anonymous ids, and
'No Army List Sent' becomes faction 'Unknown'.
"""

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from whpredict.importers.tabletop_herald import load_event  # noqa: E402

root, eid, name, date, rounds, players, bundle = sys.argv[1:8]
text = Path(bundle).read_text(encoding="utf-8").strip()
ranking_part, pairing_part = text.split("\n---\n", 1)
lines = []
for line in ranking_part.splitlines():
    idx, handle, rest = line.split("|", 2)
    if "@" in handle:
        handle = f"anon-{eid[:3]}-{idx}"
    rest = rest.replace("~No Army List Sent", "~Unknown")
    lines.append(f"{idx}|{handle}|{rest}")
d = Path(root) / eid
d.mkdir(parents=True, exist_ok=True)
(d / "players.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
(d / "rounds.txt").write_text(pairing_part.strip() + "\n", encoding="utf-8")
(d / "meta.json").write_text(json.dumps({
    "event_id": eid, "name": name, "date": date, "country": "DE", "rounds": int(rounds),
    "players": int(players), "ruleset": "unverified (2026 season)",
    "url": f"https://www.tabletop-herald.com/en/warhammer-40000/de/tournaments/{eid}",
    "collected": "2026-11-28", "method": "rendered public pages, card-based parser (tools/herald_collect.js)",
}, ensure_ascii=False) + "\n", encoding="utf-8")
games, rep = load_event(d)
print(f"{eid} {name}: {rep.games} games, conflicts {rep.skipped_conflict}, unknown {rep.skipped_unknown_player}, no-result {rep.skipped_no_result}")
