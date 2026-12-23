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


def test_calibration_compares_the_same_decisive_games():
    import numpy as np
    bands = walkforward.favourite_bands(np.array([0.9] * 5 + [0.55]), np.array([1, 0, 1, 0, 1, np.nan]))
    assert bands[-1] == {"band": "0.70-1.00", "n": 5, "mean_pred": 0.9, "accuracy": 0.6}
    assert all(not b["n"] and b["accuracy"] is None and b["mean_pred"] is None for b in bands[:-1])
