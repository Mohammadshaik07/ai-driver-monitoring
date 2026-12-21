from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../backend")))

from app.detectors import ALCOHOL_DISCLAIMER, CARDIAC_DISTRESS_DISCLAIMER  # noqa: E402
from app.risk_engine import RiskConfig, RiskEngine  # noqa: E402


def test_brief_eye_closure_does_not_trigger_alert():
    engine = RiskEngine(RiskConfig())
    res = engine.evaluate(
        session_key="s1",
        drowsiness={"eye_closure_duration_s": 0.25, "perclos_60s": 0.08},
        alcohol={"classification": "no_risk_detected"},
        distress={"distress_flag": False},
        timestamp=10.0,
    )
    assert res.severity == "NORMAL"
    assert len(res.triggered_events) == 0


def test_prolonged_eye_closure_triggers_high_drowsiness_and_cooldown():
    engine = RiskEngine(RiskConfig(alert_cooldown_s=15.0))
    res1 = engine.evaluate(
        session_key="s2",
        drowsiness={"eye_closure_duration_s": 1.8, "yawn_duration_s": 0.0, "perclos_60s": 0.2},
        alcohol={"classification": "no_risk_detected"},
        distress={"distress_flag": False},
        timestamp=100.0,
    )
    assert res1.severity in ("HIGH", "CRITICAL")
    assert len(res1.triggered_events) == 1
    assert res1.triggered_events[0].category == "drowsiness"

    # Immediate repeat inside cooldown window must be suppressed
    res2 = engine.evaluate(
        session_key="s2",
        drowsiness={"eye_closure_duration_s": 2.2, "perclos_60s": 0.25},
        alcohol={"classification": "no_risk_detected"},
        distress={"distress_flag": False},
        timestamp=105.0,
    )
    assert len(res2.triggered_events) == 0

    # After cooldown expires, new event may emit
    res3 = engine.evaluate(
        session_key="s2",
        drowsiness={"eye_closure_duration_s": 2.2, "perclos_60s": 0.25},
        alcohol={"classification": "no_risk_detected"},
        distress={"distress_flag": False},
        timestamp=116.0,
    )
    assert len(res3.triggered_events) == 1


def test_single_container_without_behaviour_does_not_confirm_alcohol_alert():
    engine = RiskEngine(RiskConfig())
    res = engine.evaluate(
        session_key="s3",
        drowsiness={},
        alcohol={
            "container_detected": True,
            "container_count_30s": 1,
            "sway_score": 0.1,
            "abnormal_behaviour": False,
            "classification": "container_only",
        },
        distress={},
        timestamp=20.0,
    )
    assert all(e.category != "alcohol_risk" for e in res.triggered_events)
    assert ALCOHOL_DISCLAIMER in res.active_disclaimers


def test_multi_indicator_alcohol_risk_emits_suspected_warning_with_disclaimer():
    engine = RiskEngine(RiskConfig())
    res = engine.evaluate(
        session_key="s4",
        drowsiness={},
        alcohol={
            "container_detected": True,
            "container_count_30s": 4,
            "sway_score": 0.72,
            "yaw_std": 16.0,
            "roll_std": 12.0,
            "abnormal_behaviour": True,
            "classification": "suspected_impairment",
        },
        distress={},
        timestamp=50.0,
    )
    alcohol_events = [e for e in res.triggered_events if e.category == "alcohol_risk"]
    assert len(alcohol_events) == 1
    assert "suspected" in alcohol_events[0].summary.lower()
    assert alcohol_events[0].disclaimer == ALCOHOL_DISCLAIMER


def test_unresponsiveness_triggers_critical_distress_with_medical_disclaimer():
    engine = RiskEngine(RiskConfig())
    res = engine.evaluate(
        session_key="s5",
        drowsiness={},
        alcohol={},
        distress={
            "visual_unresponsiveness": True,
            "unresponsive_duration_s": 7.5,
            "sustained_head_droop": True,
            "head_droop_duration_s": 5.0,
            "distress_flag": True,
        },
        timestamp=200.0,
    )
    assert res.severity == "CRITICAL"
    dist_events = [e for e in res.triggered_events if e.category == "cardiac_distress"]
    assert len(dist_events) == 1
    assert dist_events[0].severity == "CRITICAL"
    assert dist_events[0].disclaimer == CARDIAC_DISTRESS_DISCLAIMER
