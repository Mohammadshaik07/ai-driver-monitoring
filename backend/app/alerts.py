"""Intelligent alert manager with honest external-provider status reporting.

Supports:
- In-app WebSocket alert payloads
- Tiered audio cue directive for frontend Web Audio API
- Twilio SMS emergency notification (reports `dry_run` when credentials are empty)
- SMTP email emergency notification (reports `dry_run` when credentials are empty)
"""
from __future__ import annotations

import json
import smtplib
import urllib.parse
import urllib.request
from base64 import b64encode
from email.message import EmailMessage
from typing import Any, Dict, List, Optional

from app.risk_engine import TriggeredRiskEvent


class AlertManager:
    """Routes triggered risk events to configured notification channels."""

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
    ) -> None:
        self.twilio_account_sid = twilio_account_sid.strip()
        self.twilio_auth_token = twilio_auth_token.strip()
        self.twilio_from_number = twilio_from_number.strip()
        self.smtp_host = smtp_host.strip()
        self.smtp_port = smtp_port
        self.smtp_user = smtp_user.strip()
        self.smtp_password = smtp_password
        self.smtp_from_email = smtp_from_email.strip()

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

    def build_alert_message(self, event: TriggeredRiskEvent, driver_name: str) -> str:
        msg = (
            "[DMS {severity}] Driver: {driver}. {summary} "
            "(Score: {score:.1f}/100, Duration: {dur:.1f}s)."
        ).format(
            severity=event.severity,
            driver=driver_name,
            summary=event.summary,
            score=event.risk_score,
            dur=event.duration_seconds,
        )
        if event.disclaimer:
            msg += " Note: " + event.disclaimer
        return msg

    def send_sms(self, to_phone: str, body: str) -> Dict[str, str]:
        if not to_phone:
            return {"channel": "sms", "recipient": "", "status": "skipped", "error": "No phone number"}
        if not self.sms_configured:
            return {
                "channel": "sms",
                "recipient": to_phone,
                "status": "dry_run",
                "error": "Twilio credentials not configured; alert logged locally only.",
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
                "error": "SMTP credentials not configured; alert logged locally only.",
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
                    server.login(self.smtp_user, self.smtp_password)
                server.send_message(msg)
            return {"channel": "email", "recipient": to_email, "status": "sent", "error": ""}
        except Exception as exc:
            return {"channel": "email", "recipient": to_email, "status": "failed", "error": str(exc)}

    def dispatch(
        self,
        event: TriggeredRiskEvent,
        driver_name: str,
        emergency_contacts: Optional[List[Dict[str, str]]] = None,
    ) -> Dict[str, Any]:
        """Dispatch an event to in-app, audio, and (for HIGH/CRITICAL) contacts."""
        message = self.build_alert_message(event, driver_name)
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

        if event.severity in ("HIGH", "CRITICAL") and emergency_contacts:
            subject = "[DMS {0}] Driver Safety Alert — {1}".format(
                event.severity, event.category.replace("_", " ").title()
            )
            for contact in emergency_contacts:
                if contact.get("phone"):
                    logs.append(self.send_sms(contact["phone"], message))
                if contact.get("email"):
                    logs.append(self.send_email(contact["email"], subject, message))

        return {
            "category": event.category,
            "severity": event.severity,
            "summary": event.summary,
            "message": message,
            "audio_pattern": self.audio_pattern_for_severity(event.severity),
            "disclaimer": event.disclaimer,
            "explanation_json": json.dumps(event.explanation),
            "delivery_logs": logs,
        }
