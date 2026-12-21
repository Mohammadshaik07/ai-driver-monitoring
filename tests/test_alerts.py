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
    )
    assert out["audio_pattern"] == "emergency_siren"
    statuses = {entry["channel"]: entry["status"] for entry in out["delivery_logs"]}
    assert statuses["in_app"] == "sent"
    assert statuses["audio"] == "sent"
    assert statuses["sms"] == "dry_run"
    assert statuses["email"] == "dry_run"
