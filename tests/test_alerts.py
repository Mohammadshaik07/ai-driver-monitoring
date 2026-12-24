from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../backend")))

from app.alerts import AlertManager  # noqa: E402
from app.risk_engine import TriggeredRiskEvent  # noqa: E402


def test_alert_manager_reports_dry_run_honestly_without_credentials():
    mgr = AlertManager()
    status = mgr.get_channel_status()
    assert status["sms"] == "dry_run_no_credentials"
    assert status["email"] == "dry_run_no_credentials"

    ev = TriggeredRiskEvent(
        category="cardiac_distress",
        severity="CRITICAL",
        risk_score=92.0,
        confidence=0.78,
        duration_seconds=7.0,
        summary="Possible medical distress detected",
        explanation={"unresponsive_duration_s": 7.0},
        disclaimer="A camera cannot diagnose a heart attack.",
    )
    out = mgr.dispatch(
        ev,
        driver_name="Arjun",
        emergency_contacts=[{"name": "Priya", "phone": "+919999999999", "email": "p@example.com"}],
        force_escalate=True,
    )
    assert out["audio_pattern"] == "emergency_siren"
    statuses = {entry["channel"]: entry["status"] for entry in out["delivery_logs"]}
    assert statuses["in_app"] == "sent"
    assert statuses["audio"] == "sent"
    assert statuses["sms"] == "dry_run"
    assert statuses["email"] == "dry_run"


def test_continuous_critical_streak_triggers_emergency_escalation():
    mgr = AlertManager(
        critical_streak_threshold=2,
        critical_window_s=120.0,
        escalation_cooldown_s=180.0,
    )
    ev = TriggeredRiskEvent(
        category="cardiac_distress",
        severity="CRITICAL",
        risk_score=95.0,
        confidence=0.82,
        duration_seconds=6.5,
        summary="Visual unresponsiveness detected",
        explanation={"unresponsive_duration_s": 6.5},
        disclaimer="A camera cannot diagnose a heart attack.",
    )
    contacts = [
        {"name": "Contact 1", "phone": "+919111111111", "email": "c1@example.com", "priority": 1},
        {"name": "Contact 2", "phone": "+919222222222", "email": "c2@example.com", "priority": 2},
    ]

    first = mgr.dispatch(ev, driver_name="Shaik", emergency_contacts=contacts, session_key="esc1", timestamp=100.0)
    assert first["escalated"] is False
    assert first["critical_streak"] == 1
    assert first["escalation_status"] == "watching_streak_1_of_2"
    assert all(l["channel"] in ("in_app", "audio") for l in first["delivery_logs"])

    second = mgr.dispatch(ev, driver_name="Shaik", emergency_contacts=contacts, session_key="esc1", timestamp=120.0)
    assert second["escalated"] is True
    assert second["critical_streak"] == 2
    assert second["escalation_status"] == "dry_run"
    # Escalated alert must target ALL emergency contacts (SMS + Email each)
    sms_recipients = {l["recipient"] for l in second["delivery_logs"] if l["channel"] == "sms"}
    email_recipients = {l["recipient"] for l in second["delivery_logs"] if l["channel"] == "email"}
    assert sms_recipients == {"+919111111111", "+919222222222"}
    assert email_recipients == {"c1@example.com", "c2@example.com"}

    # Inside escalation cooldown -> no duplicate SMS/Email spam
    third = mgr.dispatch(ev, driver_name="Shaik", emergency_contacts=contacts, session_key="esc1", timestamp=140.0)
    assert third["escalated"] is False
    assert all(l["channel"] in ("in_app", "audio") for l in third["delivery_logs"])
