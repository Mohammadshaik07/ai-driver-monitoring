from __future__ import annotations

import csv
import io
import json
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import (
    get_current_user,
    get_or_create_driver_profile,
    require_admin,
)
from app.db.connection import get_db
from app.db.models import (
    AlertLog,
    Incident,
    ModelMetric,
    MonitoringSession,
    User,
)
from app.db.schemas import IncidentCreate, IncidentResponse, ModelMetricCreate

router = APIRouter(prefix="/api/incidents", tags=["Incidents & Analytics"])


@router.get("/", response_model=List[IncidentResponse])
def list_incidents(
    category: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[IncidentResponse]:
    query = db.query(Incident)
    if user.role != "admin":
        profile = get_or_create_driver_profile(user, db)
        query = query.filter(Incident.driver_id == profile.id)
    if category:
        query = query.filter(Incident.category == category)
    if severity:
        query = query.filter(Incident.severity == severity.upper())
    items = query.order_by(Incident.created_at.desc()).limit(limit).all()
    return [IncidentResponse.from_orm(i) for i in items]


@router.post("/", response_model=IncidentResponse, status_code=201)
def create_incident(
    payload: IncidentCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> IncidentResponse:
    profile = get_or_create_driver_profile(user, db)
    inc = Incident(
        session_id=payload.session_id,
        driver_id=profile.id,
        category=payload.category,
        severity=payload.severity.upper(),
        risk_score=payload.risk_score,
        confidence=payload.confidence,
        duration_seconds=payload.duration_seconds,
        summary=payload.summary,
        explanation_json=json.dumps(payload.explanation),
        disclaimer=payload.disclaimer,
    )
    db.add(inc)
    db.commit()
    db.refresh(inc)
    return IncidentResponse.from_orm(inc)


@router.patch("/{incident_id}/acknowledge", response_model=IncidentResponse)
def acknowledge_incident(
    incident_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> IncidentResponse:
    inc = db.query(Incident).filter(Incident.id == incident_id).first()
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found.")
    if user.role != "admin":
        profile = get_or_create_driver_profile(user, db)
        if inc.driver_id != profile.id:
            raise HTTPException(status_code=403, detail="Forbidden.")
    inc.acknowledged = True
    db.commit()
    db.refresh(inc)
    return IncidentResponse.from_orm(inc)


@router.delete("/reset")
def reset_monitoring_data(
    scope: str = Query(default="mine", description="'mine' or 'all' (admin only)"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Delete recorded incidents, alert logs, and completed sessions safely."""
    reset_all = scope.lower() == "all" and user.role == "admin"
    if scope.lower() == "all" and user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin role required to reset all fleet data.")

    if reset_all:
        deleted_logs = db.query(AlertLog).delete(synchronize_session=False)
        deleted_incidents = db.query(Incident).delete(synchronize_session=False)
        deleted_sessions = db.query(MonitoringSession).filter(
            MonitoringSession.status != "active"
        ).delete(synchronize_session=False)
    else:
        profile = get_or_create_driver_profile(user, db)
        inc_ids = [
            row[0]
            for row in db.query(Incident.id)
            .filter(Incident.driver_id == profile.id)
            .all()
        ]
        deleted_logs = 0
        if inc_ids:
            deleted_logs = db.query(AlertLog).filter(
                AlertLog.incident_id.in_(inc_ids)
            ).delete(synchronize_session=False)
        deleted_incidents = db.query(Incident).filter(
            Incident.driver_id == profile.id
        ).delete(synchronize_session=False)
        deleted_sessions = db.query(MonitoringSession).filter(
            MonitoringSession.driver_id == profile.id,
            MonitoringSession.status != "active",
        ).delete(synchronize_session=False)

    db.commit()
    return {
        "status": "reset_complete",
        "scope": "all" if reset_all else "mine",
        "deleted_incidents": deleted_incidents,
        "deleted_alert_logs": deleted_logs,
        "deleted_sessions": deleted_sessions,
    }


@router.get("/export/csv")
def export_incidents_csv(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    query = db.query(Incident)
    if user.role != "admin":
        profile = get_or_create_driver_profile(user, db)
        query = query.filter(Incident.driver_id == profile.id)
    rows = query.order_by(Incident.created_at.desc()).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "id",
            "session_id",
            "driver_id",
            "category",
            "severity",
            "risk_score",
            "confidence",
            "duration_seconds",
            "summary",
            "acknowledged",
            "created_at",
            "disclaimer",
        ]
    )
    for r in rows:
        writer.writerow(
            [
                r.id,
                r.session_id,
                r.driver_id,
                r.category,
                r.severity,
                r.risk_score,
                r.confidence,
                r.duration_seconds,
                r.summary,
                r.acknowledged,
                r.created_at.isoformat(),
                r.disclaimer,
            ]
        )
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=dms_incidents.csv"},
    )


@router.get("/analytics/summary")
def analytics_summary(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    inc_q = db.query(Incident)
    sess_q = db.query(MonitoringSession)
    if user.role != "admin":
        profile = get_or_create_driver_profile(user, db)
        inc_q = inc_q.filter(Incident.driver_id == profile.id)
        sess_q = sess_q.filter(MonitoringSession.driver_id == profile.id)

    incidents = inc_q.all()
    sessions = sess_q.all()

    by_category: Dict[str, int] = {
        "drowsiness": 0,
        "alcohol_risk": 0,
        "cardiac_distress": 0,
    }
    by_severity: Dict[str, int] = {
        "LOW": 0,
        "MEDIUM": 0,
        "HIGH": 0,
        "CRITICAL": 0,
    }
    by_day: Dict[str, int] = {}
    for inc in incidents:
        by_category[inc.category] = by_category.get(inc.category, 0) + 1
        by_severity[inc.severity] = by_severity.get(inc.severity, 0) + 1
        day_key = inc.created_at.strftime("%Y-%m-%d")
        by_day[day_key] = by_day.get(day_key, 0) + 1

    avg_risk = (
        sum(i.risk_score for i in incidents) / float(len(incidents))
        if incidents
        else 0.0
    )
    avg_fps = (
        sum(s.avg_fps for s in sessions if s.avg_fps > 0)
        / float(max(1, sum(1 for s in sessions if s.avg_fps > 0)))
        if sessions
        else 0.0
    )
    unack = sum(1 for i in incidents if not i.acknowledged)
    alert_q = db.query(func.count(AlertLog.id))
    if user.role != "admin":
        alert_q = alert_q.join(Incident, AlertLog.incident_id == Incident.id).filter(
            Incident.driver_id == profile.id
        )
    alert_log_count = alert_q.scalar() or 0

    return {
        "total_incidents": len(incidents),
        "unacknowledged_incidents": unack,
        "total_sessions": len(sessions),
        "total_alert_deliveries": alert_log_count,
        "avg_risk_score": round(avg_risk, 1),
        "avg_session_fps": round(avg_fps, 1),
        "by_category": by_category,
        "by_severity": by_severity,
        "timeline": [
            {"date": k, "count": v} for k, v in sorted(by_day.items())
        ],
    }


@router.get("/metrics/models")
def list_model_metrics(db: Session = Depends(get_db)) -> List[Dict[str, Any]]:
    rows = db.query(ModelMetric).order_by(ModelMetric.evaluated_at.desc()).all()
    return [
        {
            "id": r.id,
            "model_name": r.model_name,
            "task": r.task,
            "version": r.version,
            "precision": r.precision,
            "recall": r.recall,
            "f1_score": r.f1_score,
            "map50": r.map50,
            "map50_95": r.map50_95,
            "inference_ms": r.inference_ms,
            "fps": r.fps,
            "dataset_name": r.dataset_name,
            "lighting_condition": r.lighting_condition,
            "notes": r.notes,
            "evaluated_at": r.evaluated_at.isoformat(),
        }
        for r in rows
    ]


@router.post("/metrics/models", status_code=201)
def record_model_metric(
    payload: ModelMetricCreate,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    row = ModelMetric(**payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "model_name": row.model_name, "status": "recorded"}
