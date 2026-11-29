"""Import Tabletop Herald events collected from their public pages.

An event folder holds three files (see docs/DATA.md for how they're collected):

  meta.json    {"event_id", "name", "date", "rounds", "ruleset", "url", ...}
  players.txt  one line per ranked player:  idx|handle|team~faction[~detachment]|results
               results is a W/L/D string, one letter per round played
  rounds.txt   one line per round:  <round> a-b a-b ...  (indices into players.txt;
               '?handle' marks a player missing from the rankings). A pair may carry
               battle points as a-b:vpA-vpB (collected from 2026-11-29 onwards).

Winners come from the rankings' per-round W/L/D. A game is kept only if the
result is known for at least one side and, when known for both, they agree.
Results strings shorter than the number of rounds (players who dropped) can't
be aligned to rounds, so they're only used through the opponent's full string.
"""

from __future__ import annotations

import datetime as dt
import json
from dataclasses import dataclass, field
from pathlib import Path

from ..schemas import GameRecord, MatchPacket

_OPPOSITE = {"W": "L", "L": "W", "D": "D"}
_FACTION_FIX = {"T’au Empire": "T'au Empire"}
_NO_TEAM = {"No Team", "Ohne Team", "Kein Team"}


@dataclass
class _Player:
    handle: str
    team: str | None
    faction: str
    detachment: str | None
    results: str


@dataclass
class ImportReport:
    event_id: str
    games: int = 0
    skipped_unknown_player: int = 0
    skipped_no_result: int = 0
    skipped_conflict: int = 0
    notes: list[str] = field(default_factory=list)


def _parse_players(path: Path) -> list[_Player]:
    players = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        head, results = line.rsplit("|", 1)  # detachment text may itself contain " | "
        idx, handle, info = head.split("|", 2)
        parts = info.split("~")
        team = parts[0] if parts and parts[0] not in _NO_TEAM else None
        faction = parts[1] if len(parts) > 1 else parts[0]
        detachment = parts[2] if len(parts) > 2 and parts[2] not in ("", "+1") else None
        if int(idx) != len(players):
            raise ValueError(f"{path}: player indices must be 0..n-1 in order (line {idx})")
        players.append(_Player(handle, team, _FACTION_FIX.get(faction, faction), detachment, results.strip()))
    return players


def load_event(folder: str | Path) -> tuple[list[GameRecord], ImportReport]:
    folder = Path(folder)
    meta = json.loads((folder / "meta.json").read_text())
    rounds = int(meta["rounds"])
    date = dt.date.fromisoformat(meta["date"])
    players = _parse_players(folder / "players.txt")
    report = ImportReport(event_id=meta["event_id"])

    def result(p: _Player, r: int) -> str | None:
        return p.results[r - 1] if len(p.results) == rounds else None

    records = []
    for line in (folder / "rounds.txt").read_text().splitlines():
        if not line.strip():
            continue
        head, *pairs = line.split()
        r = int(head)
        # A player can play only once per round; if a parse glitch shows them twice,
        # drop every game that involves them in that round.
        seen: dict[str, int] = {}
        vps = {}
        for i, pair in enumerate(pairs):
            if ":" in pair:
                pair, vp = pair.split(":", 1)
                pairs[i] = pair
                try:
                    va, vb = (int(x) for x in vp.split("-", 1))
                    vps[pair] = (va, vb)
                except ValueError:
                    pass
        for pair in pairs:
            for side in pair.split("-", 1):
                seen[side] = seen.get(side, 0) + 1
        for pair in pairs:
            if any(seen[s] > 1 for s in pair.split("-", 1)):
                report.skipped_conflict += 1
                continue
            a_s, b_s = pair.split("-", 1)
            if a_s.startswith("?") or b_s.startswith("?"):
                report.skipped_unknown_player += 1
                continue
            a, b = players[int(a_s)], players[int(b_s)]
            ra, rb = result(a, r), result(b, r)
            if ra is None and rb is None:
                report.skipped_no_result += 1
                continue
            if ra is not None and rb is not None and _OPPOSITE[ra] != rb:
                report.skipped_conflict += 1
                continue
            res_a = ra if ra is not None else _OPPOSITE[rb]
            winner = {"W": "A", "L": "B", "D": "draw"}[res_a]
            va, vb = vps.get(pair, (None, None))
            if va is not None and ((va > vb and winner != "A") or (vb > va and winner != "B") or (va == vb and winner != "draw")):
                va = vb = None  # battle points that disagree with the recorded result are dropped, not trusted
            records.append(GameRecord(
                packet=MatchPacket(
                    game_id=f"TH-{meta['event_id']}-R{r}-{a_s}-{b_s}",
                    date=date,
                    rules_snapshot=meta.get("ruleset", "unknown"),
                    player_a=f"th:{a.handle}", player_b=f"th:{b.handle}",
                    faction_a=a.faction, faction_b=b.faction,
                    detachment_a=a.detachment, detachment_b=b.detachment,
                    event=meta.get("name"),
                    round=r,
                ),
                winner=winner,
                vp_a=va, vp_b=vb,
                source=meta.get("url"),
            ))
    report.games = len(records)
    return records, report


def load_all(root: str | Path) -> tuple[list[GameRecord], list[ImportReport]]:
    """Load every event folder under root (folders containing meta.json)."""
    games, reports = [], []
    for meta in sorted(Path(root).glob("*/meta.json")):
        g, rep = load_event(meta.parent)
        games.extend(g)
        reports.append(rep)
    return games, reports
