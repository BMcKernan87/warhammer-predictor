from whpredict import walkforward
from whpredict.synthetic import generate


def test_walkforward_scores_only_after_warmup_and_finds_signal():
    games = generate(900, seed=4)
    r = walkforward.run(games, min_train=200, n_boot=300)
    assert 0 < r["n_scored"] < r["n_games_total"]
    assert r["models"]["full"]["brier"] < r["models"]["base_rate"]["brier"]
    assert sum(b["n"] for b in r["by_confidence"]) > 0


def test_report_builds(tmp_path):
    import json
    from whpredict.evaluate import train
    from whpredict.report import build
    games = generate(400, seed=2)
    pred = train(games)
    text = build(pred, games[-1].packet, games, "data/playbooks.json", None)
    assert "## Why: what moves the prediction" in text and "## How each army is expected to play" in text
    assert "pts |" in text
