"""Load and split game records.

CSV format: see data/templates/games_template.csv and docs/DATA.md.
"""

from __future__ import annotations

import csv
import datetime as dt
import hashlib
import json
from pathlib import Path
from typing import Iterable

from .schemas import MAX_ROUNDS, GameRecord, MatchPacket

PACKET_COLUMNS = [
    "game_id", "date", "rules_snapshot", "player_a", "player_b", "faction_a", "faction_b",
    "detachment_a", "detachment_b", "mission_a", "mission_b", "terrain_format", "layout",
    "first_turn", "event", "round", "list_a", "list_b",
]
OUTCOME_COLUMNS = ["winner", "vp_a", "vp_b", "source"] + [
    f"r{r}_vp_{s}" for r in range(1, MAX_ROUNDS + 1) for s in ("a", "b")
]


def _blank(v: str | None) -> str | None:
    v = (v or "").strip()
    return v or None


def _int(v: str | None) -> int | None:
    v = _blank(v)
    return int(v) if v is not None else None


def row_to_record(row: dict[str, str]) -> GameRecord:
    packet = MatchPacket(
        game_id=row["game_id"].strip(),
        date=dt.date.fromisoformat(row["date"].strip()),
        rules_snapshot=row["rules_snapshot"].strip(),
        player_a=row["player_a"].strip(),
        player_b=row["player_b"].strip(),
        faction_a=row["faction_a"].strip(),
        faction_b=row["faction_b"].strip(),
        detachment_a=_blank(row.get("detachment_a")),
        detachment_b=_blank(row.get("detachment_b")),
        mission_a=_blank(row.get("mission_a")),
        mission_b=_blank(row.get("mission_b")),
        terrain_format=_blank(row.get("terrain_format")),
        layout=_blank(row.get("layout")),
        first_turn=_blank(row.get("first_turn")),  # type: ignore[arg-type]
        event=_blank(row.get("event")),
        round=_int(row.get("round")),
        list_a=_blank(row.get("list_a")),
        list_b=_blank(row.get("list_b")),
    )
    rounds_a = [_int(row.get(f"r{r}_vp_a")) for r in range(1, MAX_ROUNDS + 1)]
    rounds_b = [_int(row.get(f"r{r}_vp_b")) for r in range(1, MAX_ROUNDS + 1)]
    return GameRecord(
        packet=packet,
        winner=row["winner"].strip(),  # type: ignore[arg-type]
        vp_a=_int(row.get("vp_a")),
        vp_b=_int(row.get("vp_b")),
        round_vp_a=rounds_a if any(v is not None for v in rounds_a) else None,
        round_vp_b=rounds_b if any(v is not None for v in rounds_b) else None,
        source=_blank(row.get("source")),
    )


def load_games(path: str | Path) -> list[GameRecord]:
    """Load, validate and date-sort games. Raises on duplicate IDs or bad rows."""
    records: list[GameRecord] = []
    errors: list[str] = []
    with open(path, newline="", encoding="utf-8") as f:
        for i, row in enumerate(csv.DictReader(f), start=2):
            try:
                records.append(row_to_record(row))
            except Exception as exc:  # collect every bad row, not just the first
                errors.append(f"line {i}: {exc}")
    ids = [r.packet.game_id for r in records]
    dupes = {g for g in ids if ids.count(g) > 1}
    if dupes:
        errors.append(f"duplicate game_id(s): {sorted(dupes)}")
    if errors:
        raise ValueError("invalid games file:\n  " + "\n  ".join(errors))
    return sorted(records, key=lambda r: (r.packet.date, r.packet.round or 0, r.packet.game_id))


def write_games(records: Iterable[GameRecord], path: str | Path) -> None:
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=PACKET_COLUMNS + OUTCOME_COLUMNS)
        w.writeheader()
        for r in records:
            row = {k: ("" if v is None else str(v)) for k, v in r.packet.model_dump().items()}
            row.update(winner=r.winner, vp_a=r.vp_a or "", vp_b=r.vp_b or "", source=r.source or "")
            for s, rounds in (("a", r.round_vp_a), ("b", r.round_vp_b)):
                for idx in range(MAX_ROUNDS):
                    v = rounds[idx] if rounds and idx < len(rounds) else None
                    row[f"r{idx + 1}_vp_{s}"] = "" if v is None else str(v)
            w.writerow(row)


def time_split(records: list[GameRecord], cutoff: dt.date) -> tuple[list[GameRecord], list[GameRecord]]:
    """Time-forward split: train strictly before cutoff, test on/after. Whole games only."""
    train = [r for r in records if r.packet.date < cutoff]  # whole events stay on one side
    test = [r for r in records if r.packet.date >= cutoff]
    return train, test


def packet_sha256(packet: MatchPacket) -> str:
    payload = json.dumps(packet.model_dump(mode="json"), sort_keys=True).encode()
    return hashlib.sha256(payload).hexdigest()


def file_sha256(path: str | Path) -> str:
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()
