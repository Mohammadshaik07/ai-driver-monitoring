from __future__ import annotations

import json
import time
from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    WebSocket,
    WebSocketDisconnect,
)
from sqlalchemy.orm import Session

from app.alerts import AlertManager
from app.api.deps import get_current_user, get_or_create_driver_profile
from app.config import settings
from app.db.connection import SessionLocal, get_db
from app.db.models import AlertLog, DriverProfile, Incident, MonitoringSession, User
from app.db.schemas import FrameAnalyzeRequest
from app.pipeline import MonitoringPipeline, decode_base64_image
from app.security import decode_access_token

router = APIRouter(tags=["Live Monitoring"])

# Shared runtime singletons
pipeline = MonitoringPipeline()
alert_manager = AlertManager(
    twilio_account_sid=settings.twilio_account_sid,
    twilio_auth_token=settings.twilio_auth_token,
    twilio_from_number=settings.twilio_from_number,
    smtp_host=settings.smtp_host,
    smtp_port=settings.smtp_port,
    smtp_user=settings.smtp_user,
    smtp_password=settings.smtp_password,
    smtp_from_email=settings.smtp_from_email,
)


def _persist_triggered_events(
    db: Session,
    session_obj: Optional[MonitoringSession],
    profile: DriverProfile,
    driver_name: str,
    triggered_events: List[Any],
    session_key: str = "default",
    timestamp: Optional[float] = None,
) -> List[Dict[str, Any]]:
    contacts = [
        {
            "name": c.name,
            "phone": c.phone,
            "email": c.email,
            "priority": c.priority,
        }
        for c in profile.emergency_contacts
    ]
    dispatched_alerts: List[Dict[str, Any]] = []
    for ev in triggered_events:
        dispatch_out = alert_manager.dispatch(
            ev,
            driver_name=driver_name,
            emergency_contacts=contacts,
            session_key=session_key,
            timestamp=timestamp,
            vehicle_id=profile.vehicle_id,
            driver_phone=profile.phone,
        )
        incident = Incident(
            session_id=session_obj.id if session_obj else None,
            driver_id=profile.id,
            category=ev.category,
            severity=ev.severity,
            risk_score=ev.risk_score,
            confidence=ev.confidence,
            duration_seconds=ev.duration_seconds,
            summary=ev.summary,
            explanation_json=dispatch_out["explanation_json"],
            disclaimer=ev.disclaimer,
        )
        db.add(incident)
        db.flush()
        for log_entry in dispatch_out["delivery_logs"]:
            db.add(
                AlertLog(
                    incident_id=incident.id,
                    channel=log_entry["channel"],
                    recipient=log_entry["recipient"],
                    delivery_status=log_entry["status"],
                    error_message=log_entry["error"],
                )
            )
        dispatch_out["incident_id"] = incident.id
        dispatched_alerts.append(dispatch_out)
    if dispatched_alerts:
        db.commit()
    return dispatched_alerts


@router.get("/api/monitor/status")
def monitoring_status() -> Dict[str, Any]:
    return {
        "capabilities": pipeline.get_capabilities(),
        "alert_channels": alert_manager.get_channel_status(),
        "thresholds": {
            "ear_threshold": settings.ear_threshold,
            "mar_threshold": settings.mar_threshold,
            "head_pitch_drop_deg": settings.head_pitch_drop_deg,
            "unresponsiveness_seconds": settings.unresponsiveness_seconds,
        },
    }


@router.post("/api/monitor/sessions/start")
def start_session(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Dict[str, Any]:
    profile = get_or_create_driver_profile(user, db)
    sess = MonitoringSession(driver_id=profile.id, status="active")
    db.add(sess)
    db.commit()
    db.refresh(sess)
    pipeline.reset_session("session-{0}".format(sess.id))
    return {
        "session_id": sess.id,
        "status": sess.status,
        "started_at": sess.started_at.isoformat(),
        "capabilities": pipeline.get_capabilities(),
    }


@router.post("/api/monitor/sessions/{session_id}/stop")
def stop_session(
    session_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    sess = (
        db.query(MonitoringSession)
        .filter(MonitoringSession.id == session_id)
        .first()
    )
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found.")
    if user.role != "admin":
        profile = get_or_create_driver_profile(user, db)
        if sess.driver_id != profile.id:
            raise HTTPException(status_code=403, detail="Forbidden.")
    sess.status = "completed"
    sess.ended_at = datetime.utcnow()
    db.commit()
    pipeline.reset_session("session-{0}".format(session_id))
    alert_manager.reset_session("session-{0}".format(session_id))
    return {
        "session_id": sess.id,
        "status": sess.status,
        "frames_processed": sess.frames_processed,
        "avg_fps": round(sess.avg_fps, 1),
        "peak_risk_score": round(sess.peak_risk_score, 1),
    }


@router.post("/api/monitor/analyze-frame")
def analyze_single_frame(
    payload: FrameAnalyzeRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    profile = get_or_create_driver_profile(user, db)
    try:
        frame = decode_base64_image(payload.image_base64)
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid frame image: {0}".format(exc))

    sess_obj = None
    sess_key = "driver-{0}".format(profile.id)
    if payload.session_id is not None:
        sess_obj = (
            db.query(MonitoringSession)
            .filter(MonitoringSession.id == payload.session_id)
            .first()
        )
        if sess_obj:
            if user.role != "admin" and sess_obj.driver_id != profile.id:
                raise HTTPException(status_code=403, detail="Forbidden session.")
            sess_key = "session-{0}".format(sess_obj.id)

    pipeline.apply_driver_calibration(
        baseline_ear=profile.baseline_ear,
        alert_sensitivity=profile.alert_sensitivity,
    )
    ts = payload.timestamp if payload.timestamp is not None else time.time()
    result = pipeline.analyze_frame(frame, session_key=sess_key, timestamp=ts)

    if sess_obj is not None:
        sess_obj.frames_processed += 1
        sess_obj.avg_fps = result["fps"]
        sess_obj.lighting_condition = str(result["lighting"]["condition"])
        score = float(result["risk"]["composite_score"])
        if score > sess_obj.peak_risk_score:
            sess_obj.peak_risk_score = score
        db.commit()

    from app.risk_engine import TriggeredRiskEvent

    triggered_objs = [
        TriggeredRiskEvent(**e) for e in result["risk"]["triggered_events"]
    ]
    alerts = _persist_triggered_events(
        db,
        sess_obj,
        profile,
        user.full_name,
        triggered_objs,
        session_key=sess_key,
        timestamp=ts,
    )
    result["alerts"] = alerts
    result["capabilities"] = pipeline.get_capabilities()
    return result


@router.websocket("/ws/monitor/{session_id}")
async def monitor_websocket(websocket: WebSocket, session_id: int) -> None:
    token = websocket.query_params.get("token", "")
    claims = decode_access_token(token, settings.secret_key)
    if not claims or "sub" not in claims:
        await websocket.close(code=1008)
        return

    await websocket.accept()
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == int(claims["sub"])).first()
        if not user:
            await websocket.close(code=1008)
            return
        profile = get_or_create_driver_profile(user, db)
        sess_obj = (
            db.query(MonitoringSession)
            .filter(MonitoringSession.id == session_id)
            .first()
        )
        if sess_obj and user.role != "admin" and sess_obj.driver_id != profile.id:
            await websocket.close(code=1008)
            return
        sess_key = "session-{0}".format(session_id)
        pipeline.reset_session(sess_key)
        pipeline.apply_driver_calibration(
            baseline_ear=profile.baseline_ear,
            alert_sensitivity=profile.alert_sensitivity,
        )

        await websocket.send_json(
            {
                "type": "ready",
                "session_id": session_id,
                "capabilities": pipeline.get_capabilities(),
                "alert_channels": alert_manager.get_channel_status(),
            }
        )

        from app.risk_engine import TriggeredRiskEvent

        while True:
            raw_text = await websocket.receive_text()
            try:
                msg = json.loads(raw_text)
            except Exception:
                await websocket.send_json({"type": "error", "detail": "Malformed JSON frame payload."})
                continue
            if not isinstance(msg, dict):
                continue
            if msg.get("type") == "ping":
                await websocket.send_json({"type": "pong", "ts": time.time()})
                continue
            img_b64 = msg.get("image_base64", "")
            if not img_b64:
                continue

            try:
                frame = decode_base64_image(img_b64)
            except Exception as exc:
                await websocket.send_json({"type": "error", "detail": str(exc)})
                continue

            ts = float(msg.get("timestamp") or time.time())
            result = pipeline.analyze_frame(frame, session_key=sess_key, timestamp=ts)

            if sess_obj is not None:
                sess_obj.frames_processed += 1
                sess_obj.avg_fps = result["fps"]
                sess_obj.lighting_condition = str(result["lighting"]["condition"])
                score = float(result["risk"]["composite_score"])
                if score > sess_obj.peak_risk_score:
                    sess_obj.peak_risk_score = score
                db.commit()

            triggered_objs = [
                TriggeredRiskEvent(**e) for e in result["risk"]["triggered_events"]
            ]
            alerts = _persist_triggered_events(
                db,
                sess_obj,
                profile,
                user.full_name,
                triggered_objs,
                session_key=sess_key,
                timestamp=ts,
            )
            result["type"] = "telemetry"
            result["alerts"] = alerts
            await websocket.send_json(result)
    except WebSocketDisconnect:
        pass
    finally:
        try:
            sess_done = (
                db.query(MonitoringSession)
                .filter(
                    MonitoringSession.id == session_id,
                    MonitoringSession.status == "active",
                )
                .first()
            )
            if sess_done is not None:
                sess_done.status = "completed"
                sess_done.ended_at = datetime.utcnow()
                db.commit()
        except Exception:
            db.rollback()
        pipeline.reset_session("session-{0}".format(session_id))
        alert_manager.reset_session("session-{0}".format(session_id))
        db.close()
