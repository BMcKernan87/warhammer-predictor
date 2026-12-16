"""Plan a Coach page deploy from a staged release (phase 2 R5, WC-055).

Run after tools/stage_web.py. Given the live page's release.json (read from the
artifact), this:
  * refuses a staged release built from a dirty tree or with no commit;
  * carries the live page's private meta_* entries into the staged manifest
    (those files are never in git or the staged folder) and recomputes the digest;
  * lists the files whose hash changed, the files to remove, and what to publish;
  * records the live commit and version for rollback in DEPLOY.json.
Rollback: check out the live commit, stage it the same way, and publish that
plan (or republish the files listed under rollback.files from that commit).
No network access; publishing itself is done with the artifact tools.
"""
from __future__ import annotations
import argparse
import hashlib
import json
from pathlib import Path

PRIVATE = ("meta_",)

def digest(files: dict) -> str:
    return hashlib.sha256(json.dumps(files, sort_keys=True, separators=(",", ":")).encode()).hexdigest()

def private(name: str) -> bool:
    return "/" not in name and name.startswith(PRIVATE) and name.endswith(".json")

def plan(staged: dict, live: dict, previous_version: str | None = None) -> tuple[dict, dict]:
    if not staged.get("commit") or staged.get("dirty"):
        raise ValueError("Stage from a clean checkout of a merged commit")
    files = dict(staged["files"])
    live_files = live.get("files") or {}
    carried = sorted(n for n in live_files if private(n) and n not in files)
    for name in carried:
        files[name] = live_files[name]
    manifest = {**staged, "files": files, "content_sha256": digest(files)}
    changed = sorted(n for n, h in files.items() if n not in carried and live_files.get(n) != h)
    removed = sorted(n for n in live_files if n not in files)
    deploy = {"commit": staged["commit"], "live_commit": live.get("commit"), "previous_version": previous_version,
              "carried_private": carried, "changed": changed, "removed": removed,
              "publish": changed + ["release.json"], "content_sha256": manifest["content_sha256"],
              "rollback": {"commit": live.get("commit"), "version": previous_version,
                           "files": sorted(set(changed) | set(removed))}}
    return manifest, deploy

def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--staged", type=Path, required=True, help="folder written by stage_web.py")
    parser.add_argument("--live", type=Path, required=True, help="the live page's release.json")
    parser.add_argument("--previous-version", help="the live artifact version id, kept for rollback")
    args = parser.parse_args()
    staged = json.loads((args.staged / "release.json").read_text(encoding="utf-8"))
    live = json.loads(args.live.read_text(encoding="utf-8"))
    manifest, deploy = plan(staged, live, args.previous_version)
    (args.staged / "release.json").write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    (args.staged.parent / (args.staged.name + ".DEPLOY.json")).write_text(json.dumps(deploy, indent=2) + "\n", encoding="utf-8")
    print(f"{len(deploy['changed'])} changed, {len(deploy['removed'])} removed, {len(deploy['carried_private'])} private carried; "
          f"commit {deploy['commit'][:12]} replaces {str(deploy['live_commit'])[:12]}")

if __name__ == "__main__":
    main()
