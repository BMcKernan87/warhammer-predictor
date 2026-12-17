"""Stage a local static release from web source and permitted compiled rules.
No network access or raw/private tournament records. Explicit optional aggregate data
cannot overwrite source files. Run from a clean checkout for a reproducible build.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import re
import shutil
import subprocess
from pathlib import Path

def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()

def stage(web: Path, rules: Path, dest: Path, *, commit: str | None = None,
          dirty: bool = False, extras: Path | None = None, web_files: list[str] | None = None) -> dict:
    web, rules, dest = web.resolve(), rules.resolve(), dest.resolve()
    if dest.exists():
        raise ValueError("Destination must not exist; do not overwrite a prior release")
    for source in (web, rules, extras.resolve() if extras else web):
        if source == dest or source in dest.parents or dest in source.parents:
            raise ValueError("Destination must be separate from all input directories")
    index = json.loads((rules / "index.json").read_text(encoding="utf-8"))
    if not isinstance(index.get("source"), str) or not index["source"]:
        raise ValueError("Missing rules source")
    selected = [Path("index.json")]
    snapshots = {}
    for game in ("40k", "aos"):
        section = index.get(game) or {}
        if not section.get("edition") or not section.get("last_update") or not section.get("factions"):
            raise ValueError(f"Incomplete rules index for {game}")
        seen = set()
        hashes = []
        for faction in section["factions"]:
            fid = faction["id"]
            if not isinstance(fid, str) or not re.fullmatch(r"[A-Za-z0-9_-]+", fid) or fid in seen:
                raise ValueError(f"Invalid or duplicate faction ID: {fid}")
            seen.add(fid)
            relative = Path(game) / f"{fid}.json"
            file = rules / relative
            if not file.resolve().is_relative_to(rules):
                raise ValueError(f"Rules file outside bundle: {relative}")
            actual = sha(file)
            if faction.get("sha256") and faction["sha256"] != actual:
                raise ValueError(f"Rules hash mismatch: {relative}")
            hashes.append((fid, actual))
            selected.append(relative)
        actual_snapshot = hashlib.sha256(json.dumps(sorted(hashes), separators=(",", ":")).encode("utf-8")).hexdigest()
        if section.get("snapshot_sha256") and section["snapshot_sha256"] != actual_snapshot:
            raise ValueError(f"Snapshot hash mismatch: {game}")
        snapshots[game] = actual_snapshot
    names = web_files if web_files is not None else [p.name for p in web.iterdir() if p.is_file()]
    names = sorted(n for n in names if Path(n).suffix in {".js",".html",".json",".css"} and n not in {"release.json"} and not n.startswith("."))
    if any(Path(n).name != n or not (web / n).is_file() or (web / n).is_symlink() for n in names):
        raise ValueError("Invalid web source file")
    if "index.html" not in names:
        raise ValueError("Web source has no index.html")
    allowed_extras = {"meta_40k.json", "meta_aos.json", "meta_world_40k.json", "meta_world_aos.json", "meta_winmix_40k.json", "meta_winmix_aos.json"}
    if extras:
        for name in allowed_extras:
            if (extras / name).is_file() and name in names:
                raise ValueError(f"Extra would overwrite web data: {name}")
    dest.mkdir(parents=True)
    for name in names:
        shutil.copyfile(web / name, dest / name)
    for relative in selected:
        target = dest / "rules" / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(rules / relative, target)
    if extras:
        for name in sorted(allowed_extras):
            if (extras / name).is_file():
                shutil.copyfile(extras / name, dest / name)
    files = {p.relative_to(dest).as_posix(): sha(p) for p in sorted(dest.rglob("*")) if p.is_file()}
    manifest = {"schema_version": 1, "commit": commit, "dirty": dirty,
                "rules_source": index["source"], "rules_export_dates": {g:index[g]["last_update"] for g in ("40k","aos")},
                "rules_snapshot_sha256": snapshots,
                "files": files, "content_sha256": hashlib.sha256(json.dumps(files, sort_keys=True, separators=(",", ":")).encode()).hexdigest()}
    (dest / "release.json").write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return manifest

def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rules", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--extras", type=Path)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    commit = subprocess.check_output(["git","rev-parse","HEAD"], cwd=root, text=True).strip()
    dirty = bool(subprocess.check_output(["git","status","--porcelain","--untracked-files=no"], cwd=root, text=True).strip())
    tracked = subprocess.check_output(["git","ls-files","-z","web"], cwd=root, text=True).split("\0")
    names = [p.removeprefix("web/") for p in tracked if p and p.startswith("web/")]
    manifest = stage(root / "web", args.rules, args.out, commit=commit, dirty=dirty, extras=args.extras, web_files=names)
    print(f"Staged {len(manifest['files'])} files; commit {commit[:12]}; digest {manifest['content_sha256']}")

if __name__ == "__main__":
    main()
