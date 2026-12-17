import hashlib
import importlib.util
import json
from pathlib import Path
import pytest

spec = importlib.util.spec_from_file_location("stage_web", Path(__file__).parents[1] / "tools" / "stage_web.py")
stage_web = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stage_web)

def inputs(tmp_path):
    web = tmp_path / "web"
    web.mkdir()
    (web / "index.html").write_text("<title>Coach</title>")
    rules = tmp_path / "rules"
    index = {"source": "fixture"}
    for game, edition in [("40k", "11th"), ("aos", "4th")]:
        folder = rules / game
        folder.mkdir(parents=True)
        path = folder / "T.json"
        path.write_text("{}")
        index[game] = {"edition": edition, "last_update": "fixture-date",
                       "factions": [{"id": "T", "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}]}
    (rules / "index.json").write_text(json.dumps(index))
    return web, rules

def test_stage_reproducible_and_no_overwrite(tmp_path):
    web, rules = inputs(tmp_path)
    first = stage_web.stage(web, rules, tmp_path / "one", commit="abc")
    second = stage_web.stage(web, rules, tmp_path / "two", commit="abc")
    assert first == second
    assert "rules/40k/T.json" in first["files"]
    assert first["commit"] == "abc"
    assert set(first["rules_snapshot_sha256"]) == {"40k","aos"}
    with pytest.raises(ValueError, match="Destination must not exist"):
        stage_web.stage(web, rules, tmp_path / "one")

def test_stage_rejects_modified_rules(tmp_path):
    web, rules = inputs(tmp_path)
    (rules / "40k" / "T.json").write_text('{"changed":true}')
    with pytest.raises(ValueError, match="hash mismatch"):
        stage_web.stage(web, rules, tmp_path / "out")
    assert not (tmp_path / "out").exists()

def test_stage_rejects_path_traversal(tmp_path):
    web, rules = inputs(tmp_path)
    idx = json.loads((rules / "index.json").read_text())
    idx["40k"]["factions"][0]["id"] = "../outside"
    (rules / "index.json").write_text(json.dumps(idx))
    with pytest.raises(ValueError, match="Invalid or duplicate"):
        stage_web.stage(web, rules, tmp_path / "out")

def test_stage_excludes_untracked_web_data(tmp_path):
    web, rules = inputs(tmp_path)
    (web / "private.json").write_text('{"private":true}')
    manifest = stage_web.stage(web, rules, tmp_path / "out", web_files=["index.html"])
    assert "private.json" not in manifest["files"]

def test_stage_copies_the_extras_the_page_fetches(tmp_path):
    # web/ground.js fetches meta_world_<game>.json for the data forecast; staging must pass those through
    web, rules = inputs(tmp_path)
    extras = tmp_path / "extras"
    extras.mkdir()
    for name in ("meta_40k.json", "meta_world_40k.json", "meta_world_aos.json", "meta_winmix_40k.json", "meta_winmix_aos.json", "other.json"):
        (extras / name).write_text("{}")
    manifest = stage_web.stage(web, rules, tmp_path / "out", web_files=["index.html"], extras=extras)
    assert {"meta_40k.json", "meta_world_40k.json", "meta_world_aos.json", "meta_winmix_40k.json", "meta_winmix_aos.json"} <= set(manifest["files"])
    # index.html fetches meta_winmix_<game>.json for "Compare to winning lists" (built by tools/winmix.js)
    assert 'return "meta_winmix_"+(GAME==="aos"?"aos":"40k")+".json"' in (Path(__file__).parents[1] / "web" / "index.html").read_text(encoding="utf-8")
    assert "other.json" not in manifest["files"]
    fetched = set(__import__("re").findall(r"fetch\(`(meta_world_)\$\{g\}\.json`", (Path(__file__).parents[1] / "web" / "ground.js").read_text(encoding="utf-8")))
    assert fetched == {"meta_world_"}, "ground.js still fetches meta_world_<game>.json"

def test_page_declares_utf8_and_viewport():
    # Without these a plain static host serves the page as Latin-1 (curly apostrophes in listparse.js then break
    # detachment matching) and phones lay it out at desktop width. The Claude artifact host adds them itself.
    head = (Path(__file__).parents[1] / "web" / "index.html").read_text(encoding="utf-8")[:400].lower()
    assert head.startswith("<!doctype html>")
    assert '<meta charset="utf-8">' in head
    assert 'name="viewport"' in head and "width=device-width" in head
