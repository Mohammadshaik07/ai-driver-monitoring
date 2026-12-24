"""Intelligent alert manager with continuous-critical escalation & honest status reporting.

Supports:
- In-app WebSocket popup alert payloads
- Tiered audio & voice alert directives for frontend
- Continuous CRITICAL streak detection (escalates to ALL emergency contacts via
  Twilio SMS + SMTP Email when >= 2 critical alerts occur inside 120 s)
- Honest `sent` / `dry_run` / `failed` delivery audit logs (never fakes sends)
"""
from __future__ import annotations

import json
import smtplib
import time
import urllib.parse
import urllib.request
from base64 import b64encode
from collections import deque
from email.message import EmailMessage
from typing import Any, Deque, Dict, List, Optional, Tuple

from app.risk_engine import TriggeredRiskEvent


class AlertManager:
    """Routes triggered risk events to in-app, audio, SMS, and email channels."""

    def __init__(
        self,
        twilio_account_sid: str = "",
        twilio_auth_token: str = "",
        twilio_from_number: str = "",
        smtp_host: str = "",
        smtp_port: int = 587,
        smtp_user: str = "",
        smtp_password: str = "",
        smtp_from_email: str = "",
        critical_streak_threshold: int = 2,
        critical_window_s: float = 120.0,
        escalation_cooldown_s: float = 180.0,
    ) -> None:
        self.twilio_account_sid = twilio_account_sid.strip()
        self.twilio_auth_token = twilio_auth_token.strip()
        self.twilio_from_number = twilio_from_number.strip()
        self.smtp_host = smtp_host.strip()
        self.smtp_port = smtp_port
        self.smtp_user = smtp_user.strip()
        self.smtp_password = smtp_password
        self.smtp_from_email = smtp_from_email.strip()

        self.critical_streak_threshold = max(1, int(critical_streak_threshold))
        self.critical_window_s = float(critical_window_s)
        self.escalation_cooldown_s = float(escalation_cooldown_s)

        self._critical_history: Dict[str, Deque[float]] = {}
        self._last_escalation_ts: Dict[str, float] = {}

    @property
    def sms_configured(self) -> bool:
        return bool(
            self.twilio_account_sid
            and self.twilio_auth_token
            and self.twilio_from_number
        )

    @property
    def email_configured(self) -> bool:
        return bool(self.smtp_host and self.smtp_from_email)

    def reset_session(self, session_key: str) -> None:
        self._critical_history.pop(session_key, None)
        self._last_escalation_ts.pop(session_key, None)

    def get_channel_status(self) -> Dict[str, str]:
        return {
            "in_app": "active",
            "audio": "browser_web_audio_api",
            "sms": "configured" if self.sms_configured else "dry_run_no_credentials",
            "email": "configured" if self.email_configured else "dry_run_no_credentials",
        }

    def audio_pattern_for_severity(self, severity: str) -> str:
        mapping = {
            "LOW": "soft_chime",
            "MEDIUM": "double_beep",
            "HIGH": "urgent_pulse",
            "CRITICAL": "emergency_siren",
        }
        return mapping.get(severity.upper(), "none")

    def build_alert_message(
        self,
        event: TriggeredRiskEvent,
        driver_name: str,
        vehicle_id: str = "",
        driver_phone: str = "",
        critical_streak: int = 0,
        escalated: bool = False,
    ) -> str:
        header = (
            "[EMERGENCY ESCALATION - STREAK x{0}]".format(critical_streak)
            if escalated
            else "[DMS {0}]".format(event.severity)
        )
        vehicle_part = " | Vehicle: {0}".format(vehicle_id) if vehicle_id else ""
        phone_part = " | Driver Phone: {0}".format(driver_phone) if driver_phone else ""
        msg = (
            "{header} Driver: {driver}{veh}{phone}. {summary} "
            "(Risk Score: {score:.1f}/100, Duration: {dur:.1f}s)."
        ).format(
            header=header,
            driver=driver_name,
            veh=vehicle_part,
            phone=phone_part,
            summary=event.summary,
            score=event.risk_score,
            dur=event.duration_seconds,
        )
        if escalated:
            msg += " Continuous critical alerts detected. Please check on the driver immediately."
        if event.disclaimer:
            msg += " Disclaimer: " + event.disclaimer
        return msg

    def _update_critical_streak(self, session_key: str, timestamp: float) -> Tuple[int, bool]:
        """Track continuous CRITICAL events and return (streak_count, should_escalate)."""
        hist = self._critical_history.setdefault(session_key, deque())
        cutoff = timestamp - self.critical_window_s
        while hist and hist[0] < cutoff:
            hist.popleft()
        hist.append(timestamp)
        streak = len(hist)

        if streak < self.critical_streak_threshold:
            return streak, False

        last_esc = self._last_escalation_ts.get(session_key)
        if last_esc is None or (timestamp - last_esc) >= self.escalation_cooldown_s:
            self._last_escalation_ts[session_key] = timestamp
            return streak, True
        return streak, False

    def send_sms(self, to_phone: str, body: str) -> Dict[str, str]:
        if not to_phone:
            return {"channel": "sms", "recipient": "", "status": "skipped", "error": "No phone number"}
        if not self.sms_configured:
            return {
                "channel": "sms",
                "recipient": to_phone,
                "status": "dry_run",
                "error": "Twilio credentials not configured in .env; logged locally only.",
            }
        try:
            url = "https://api.twilio.com/2010-04-01/Accounts/{0}/Messages.json".format(
                self.twilio_account_sid
            )
            payload = urllib.parse.urlencode(
                {"From": self.twilio_from_number, "To": to_phone, "Body": body}
            ).encode("utf-8")
            req = urllib.request.Request(url, data=payload, method="POST")
            auth = b64encode(
                "{0}:{1}".format(self.twilio_account_sid, self.twilio_auth_token).encode("utf-8")
            ).decode("ascii")
            req.add_header("Authorization", "Basic " + auth)
            with urllib.request.urlopen(req, timeout=8) as resp:
                if 200 <= resp.status < 300:
                    return {"channel": "sms", "recipient": to_phone, "status": "sent", "error": ""}
                return {
                    "channel": "sms",
                    "recipient": to_phone,
                    "status": "failed",
                    "error": "HTTP {0}".format(resp.status),
                }
        except Exception as exc:
            return {"channel": "sms", "recipient": to_phone, "status": "failed", "error": str(exc)}

    def send_email(self, to_email: str, subject: str, body: str) -> Dict[str, str]:
        if not to_email:
            return {"channel": "email", "recipient": "", "status": "skipped", "error": "No email"}
        if not self.email_configured:
            return {
                "channel": "email",
                "recipient": to_email,
                "status": "dry_run",
                "error": "SMTP credentials not configured in .env; logged locally only.",
            }
        try:
            msg = EmailMessage()
            msg["Subject"] = subject
            msg["From"] = self.smtp_from_email
            msg["To"] = to_email
            msg.set_content(body)
            with smtplib.SMTP(self.smtp_host, self.smtp_port, timeout=10) as server:
                server.starttls()
                if self.smtp_user and self.smtp_password:
                    server.login(self.smtp_user, self.smtp_password.replace(" ", ""))
                server.send_message(msg)
            return {"channel": "email", "recipient": to_email, "status": "sent", "error": ""}
        except Exception as exc:
            return {"channel": "email", "recipient": to_email, "status": "failed", "error": str(exc)}

    def dispatch(
        self,
        event: TriggeredRiskEvent,
        driver_name: str,
        emergency_contacts: Optional[List[Dict[str, Any]]] = None,
        session_key: str = "default",
        timestamp: Optional[float] = None,
        vehicle_id: str = "",
        driver_phone: str = "",
        force_escalate: bool = False,
    ) -> Dict[str, Any]:
        """Dispatch alert; escalate to ALL emergency contacts on continuous CRITICAL alerts."""
        ts = float(timestamp if timestamp is not None else time.time())
        critical_streak = 0
        escalated = False

        if event.severity == "CRITICAL":
            critical_streak, escalated = self._update_critical_streak(session_key, ts)
        if force_escalate:
            escalated = True
            critical_streak = max(critical_streak, self.critical_streak_threshold)

        message = self.build_alert_message(
            event,
            driver_name=driver_name,
            vehicle_id=vehicle_id,
            driver_phone=driver_phone,
            critical_streak=critical_streak,
            escalated=escalated,
        )

        logs: List[Dict[str, str]] = [
            {
                "channel": "in_app",
                "recipient": driver_name,
                "status": "sent",
                "error": "",
            },
            {
                "channel": "audio",
                "recipient": driver_name,
                "status": "sent",
                "error": "",
            },
        ]

        sorted_contacts = sorted(
            emergency_contacts or [],
            key=lambda c: int(c.get("priority", 99)),
        )

        should_notify_contacts = bool(sorted_contacts) and (
            escalated or event.severity == "HIGH"
        )
        if should_notify_contacts:
            targets = sorted_contacts if escalated else sorted_contacts[:1]
            prefix = (
                "EMERGENCY ESCALATION" if escalated else "Driver Safety Alert"
            )
            subject = "[AI Driver Monitoring - {0}] {1} ({2})".format(
                prefix,
                event.category.replace("_", " ").title(),
                driver_name,
            )
            for contact in targets:
                if contact.get("phone"):
                    logs.append(self.send_sms(str(contact["phone"]), message))
                if contact.get("email"):
                    logs.append(self.send_email(str(contact["email"]), subject, message))

        if escalated:
            escalation_status = (
                "sent"
                if any(l["channel"] in ("sms", "email") and l["status"] == "sent" for l in logs)
                else "dry_run"
                if any(l["channel"] in ("sms", "email") and l["status"] == "dry_run" for l in logs)
                else "no_contacts_configured"
            )
        elif event.severity == "CRITICAL":
            escalation_status = "watching_streak_{0}_of_{1}".format(
                critical_streak, self.critical_streak_threshold
            )
        else:
            escalation_status = "none"

        return {
            "category": event.category,
            "severity": event.severity,
            "summary": event.summary,
            "message": message,
            "audio_pattern": self.audio_pattern_for_severity(event.severity),
            "disclaimer": event.disclaimer,
            "explanation_json": json.dumps(event.explanation),
            "critical_streak": critical_streak,
            "escalated": escalated,
            "escalation_status": escalation_status,
            "delivery_logs": logs,
        }
