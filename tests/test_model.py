import datetime as dt
import json

import numpy as np
import pytest

from whpredict import data
from whpredict.evaluate import backtest, train
from whpredict.features import FEATURE_NAMES, History, walk
from whpredict.forecast import lock, make_forecast, verify
from whpredict.metrics import brier_per_game, bootstrap_mean_diff, logloss_per_game
from whpredict.outlook import RoundVPModel
from whpredict.schemas import GameRecord, MatchPacket
from whpredict.scoring import ScoringConfig, SideLedger
from whpredict.synthetic import generate


@pytest.fixture(scope="module")
def games():
    return generate(800, seed=11)


def test_csv_roundtrip(tmp_path, games):
    path = tmp_path / "g.csv"
    data.write_games(games[:50], path)
    back = data.load_games(path)
    assert [g.model_dump() for g in back] == [g.model_dump() for g in sorted(games[:50], key=lambda r: (r.packet.date, r.packet.game_id))]


def test_bad_rows_reported(tmp_path, games):
    path = tmp_path / "g.csv"
    data.write_games(games[:3], path)
    text = path.read_text().splitlines()
    text.append(text[1])  # duplicate id
    path.write_text("\n".join(text))
    with pytest.raises(ValueError, match="duplicate"):
        data.load_games(path)


def test_winner_vp_inconsistency_rejected():
    p = MatchPacket(game_id="x", date=dt.date(2026, 1, 1), rules_snapshot="s", player_a="a",
                    player_b="b", faction_a="f", faction_b="g")
    with pytest.raises(ValueError):
        GameRecord(packet=p, winner="A", vp_a=40, vp_b=80)
    GameRecord(packet=p, winner="A", vp_a=40, vp_b=80, source="concession in round 3")


def test_packet_has_no_outcome_fields():
    assert not {"winner", "vp_a", "vp_b", "round_vp_a"} & set(MatchPacket.model_fields)


def test_no_same_day_or_future_leakage(games):
    """Changing a game's result must not change its own features or same-day games' features."""
    base = {r.packet.game_id: f for r, f in walk(games)}
    target = games[400]
    flipped = [g.model_copy(update={"winner": "B" if g.winner == "A" else "A", "vp_a": None, "vp_b": None})
               if g.packet.game_id == target.packet.game_id else g for g in games]
    after = {r.packet.game_id: f for r, f in walk(flipped)}
    for g in games:
        if g.packet.date <= target.packet.date:
            assert np.allclose(base[g.packet.game_id], after[g.packet.game_id]), g.packet.game_id


def test_features_antisymmetric(games):
    h = History()
    for r, _ in walk(games[:300], h):
        pass
    p = games[350].packet
    swapped = p.model_copy(update={
        "player_a": p.player_b, "player_b": p.player_a, "faction_a": p.faction_b, "faction_b": p.faction_a,
        "mission_a": p.mission_b, "mission_b": p.mission_a,
        "first_turn": {"A": "B", "B": "A"}.get(p.first_turn or "", None)})
    assert np.allclose(h.features(p), -h.features(swapped))


def test_model_symmetric_predictions(games):
    pred = train(games[:500])
    p = games[600].packet
    swapped = p.model_copy(update={
        "player_a": p.player_b, "player_b": p.player_a, "faction_a": p.faction_b, "faction_b": p.faction_a,
        "mission_a": p.mission_b, "mission_b": p.mission_a,
        "first_turn": {"A": "B", "B": "A"}[p.first_turn]})
    pa = pred.model.predict_proba(pred.history.features(p)[None])[0]
    pb = pred.model.predict_proba(pred.history.features(swapped)[None])[0]
    assert np.allclose(pa, pb[[1, 0, 2]], atol=1e-6)


def test_backtest_beats_baselines_when_signal_exists():
    # ~600 test games: at ~240 the CI on the same planted signal still crosses zero.
    games = generate(2000, seed=11)
    report = backtest(games, games[1400].packet.date, n_boot=1000)
    m = report["models"]
    assert m["full"]["brier"] < m["base_rate"]["brier"]
    assert report["candidate_comparisons"]["full"]["base_rate"]["brier_diff"]["hi"] < 0
    assert m["full"]["accuracy"] > 0.6
    # first-turn effect was planted positive; model should learn a positive coefficient for A
    assert report["coefficients"]["full"]["A"]["first_turn"] > 0


def test_no_signal_does_not_beat_baseline():
    noise = generate(600, seed=3, skill_sd=0.0, faction_sd=0.0, first_turn_effect=0.0)
    report = backtest(noise, noise[420].packet.date, n_boot=1000)
    assert not any(report["gate_beats_strongest_baseline_95ci"].values())


def test_metrics():
    probs = np.array([[1.0, 0, 0], [0.5, 0.5, 0]])
    assert np.allclose(brier_per_game(probs, ["A", "A"]), [0, 0.5])
    assert np.isfinite(logloss_per_game(np.array([[0, 1.0, 0]]), ["A"])).all()
    d = bootstrap_mean_diff(np.array([0.1, 0.2, 0.1]), np.array([0.3, 0.3, 0.3]), 500)
    assert d["hi"] < 0


def test_ledger_caps():
    led = SideLedger(ScoringConfig(primary_cap=45, secondary_cap=40))
    for _ in range(4):
        led.score_round(15, 12)
    assert led.primary_total == 45 and led.secondary_total == 40
    assert led.primary_needed_per_round_to_cap() == 0
    with pytest.raises(ValueError):
        led.score_round(0); led.score_round(0)


def test_pace_to_cap():
    led = SideLedger(ScoringConfig(primary_cap=45))
    led.score_round(5); led.score_round(10); led.score_round(15)
    assert led.primary_needed_per_round_to_cap() == 7.5


def test_forecast_lock_and_outlook(tmp_path, games):
    pred = train(games[:500])
    f = make_forecast(pred, games[600].packet, RoundVPModel().fit(games[:500]), ScoringConfig())
    assert f.status in ("supported", "conditional")
    assert len(f.rounds) == 5 and f.rounds[0].expected_vp_a is not None
    w = f.win_probabilities
    assert abs(w.a + w.b + w.draw - 1) < 1e-9
    path = lock(f, tmp_path)
    assert verify(path)
    with pytest.raises(FileExistsError):
        lock(f, tmp_path)
    tampered = json.loads(path.read_text()); tampered["predicted_winner"] = "draw"
    path.write_text(json.dumps(tampered))
    assert not verify(path)


def test_abstain_on_unknown_everything(games):
    pred = train(games[:500])
    p = MatchPacket(game_id="new", date=dt.date(2027, 1, 1), rules_snapshot="s", player_a="nobody1",
                    player_b="nobody2", faction_a="Unknown-1", faction_b="Unknown-2")
    f = make_forecast(pred, p)
    assert f.status == "abstain" and f.win_probabilities is None
    assert all(r.expected_vp_a is None for r in f.rounds)


def test_feature_count():
    assert len(FEATURE_NAMES) == len(History().features(MatchPacket(
        game_id="x", date=dt.date(2026, 1, 1), rules_snapshot="s", player_a="a", player_b="b",
        faction_a="f", faction_b="g")))
