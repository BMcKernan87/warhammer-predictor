import importlib.util
from pathlib import Path
import pytest

spec = importlib.util.spec_from_file_location("deploy_plan", Path(__file__).parents[1] / "tools" / "deploy_plan.py")
dp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dp)

def test_plan_carries_private_files_and_lists_changes():
    live = {"commit": "old", "files": {"index.html": "a", "app.js": "b", "gone.js": "c", "meta_40k.json": "m", "rules/index.json": "r"}}
    staged = {"commit": "new", "dirty": False, "files": {"index.html": "a2", "app.js": "b", "new.js": "n", "rules/index.json": "r"}}
    manifest, deploy = dp.plan(staged, live, "v-1")
    assert manifest["files"]["meta_40k.json"] == "m"
    assert manifest["content_sha256"] == dp.digest(manifest["files"])
    assert deploy["changed"] == ["index.html", "new.js"]
    assert deploy["removed"] == ["gone.js"]
    assert deploy["publish"] == ["index.html", "new.js", "release.json"]
    assert deploy["carried_private"] == ["meta_40k.json"]
    assert deploy["rollback"] == {"commit": "old", "version": "v-1", "files": ["gone.js", "index.html", "new.js"]}

def test_plan_refuses_dirty_or_unknown_source():
    with pytest.raises(ValueError):
        dp.plan({"commit": "x", "dirty": True, "files": {}}, {"files": {}})
    with pytest.raises(ValueError):
        dp.plan({"commit": None, "dirty": False, "files": {}}, {"files": {}})

def test_private_names_only_at_top_level():
    assert dp.private("meta_world_aos.json")
    assert not dp.private("rules/meta_x.json")
    assert not dp.private("meta.js")
