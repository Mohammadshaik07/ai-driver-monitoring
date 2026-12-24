from __future__ import annotations

import os
import re
import uuid
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import (
    get_current_user,
    get_or_create_driver_profile,
    require_admin,
)
from app.db.connection import get_db
from app.db.models import (
    DriverProfile,
    EmergencyContact,
    Incident,
    MonitoringSession,
    User,
)
from app.db.schemas import (
    DriverProfileResponse,
    DriverProfileUpdate,
    EmergencyContactCreate,
    EmergencyContactResponse,
)

router = APIRouter(prefix="/api/drivers", tags=["Drivers"])

AVATAR_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "../../../uploads/avatars")
)
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
MAX_AVATAR_BYTES = 3 * 1024 * 1024  # 3 MB
_SAFE_FILENAME_RE = re.compile(r"^[a-f0-9]{32}\.(jpg|png|webp)$")


def _remove_existing_avatar(avatar_url: str) -> None:
    if not avatar_url:
        return
    filename = os.path.basename(avatar_url)
    if not _SAFE_FILENAME_RE.match(filename):
        return
    path = os.path.join(AVATAR_DIR, filename)
    if os.path.isfile(path):
        try:
            os.remove(path)
        except OSError:
            pass


def _serialize_profile(user: User, profile: DriverProfile) -> DriverProfileResponse:
    contacts = [
        EmergencyContactResponse.from_orm(c) for c in profile.emergency_contacts
    ]
    return DriverProfileResponse(
        id=profile.id,
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        license_number=profile.license_number,
        vehicle_id=profile.vehicle_id,
        phone=profile.phone,
        baseline_ear=profile.baseline_ear,
        alert_sensitivity=profile.alert_sensitivity,
        avatar_url=profile.avatar_url or "",
        emergency_contacts=contacts,
    )


@router.get("/me", response_model=DriverProfileResponse)
def get_my_profile(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> DriverProfileResponse:
    profile = get_or_create_driver_profile(user, db)
    return _serialize_profile(user, profile)


@router.put("/me", response_model=DriverProfileResponse)
def update_my_profile(
    payload: DriverProfileUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DriverProfileResponse:
    profile = get_or_create_driver_profile(user, db)
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.license_number is not None:
        profile.license_number = payload.license_number.strip()
    if payload.vehicle_id is not None:
        profile.vehicle_id = payload.vehicle_id.strip()
    if payload.phone is not None:
        profile.phone = payload.phone.strip()
    if payload.baseline_ear is not None:
        profile.baseline_ear = payload.baseline_ear
    if payload.alert_sensitivity in ("low", "standard", "high"):
        profile.alert_sensitivity = payload.alert_sensitivity
    db.commit()
    db.refresh(profile)
    db.refresh(user)
    return _serialize_profile(user, profile)


@router.post("/me/photo", response_model=DriverProfileResponse)
async def upload_my_photo(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DriverProfileResponse:
    content_type = (file.content_type or "").lower()
    ext = ALLOWED_IMAGE_TYPES.get(content_type)
    if not ext:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Please upload a JPG, PNG, or WebP photo.",
        )

    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Uploaded image file is empty.")
    if len(data) > MAX_AVATAR_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Photo is too large. Maximum allowed size is 3 MB.",
        )

    # Validate image file magic bytes (prevents spoofed Content-Type uploads)
    is_valid_magic = (
        data.startswith(b"\xff\xd8\xff")  # JPEG
        or data.startswith(b"\x89PNG\r\n\x1a\n")  # PNG
        or (len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP")  # WEBP
    )
    if not is_valid_magic:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is not a valid JPG, PNG, or WebP image.",
        )

    os.makedirs(AVATAR_DIR, exist_ok=True)
    profile = get_or_create_driver_profile(user, db)
    _remove_existing_avatar(profile.avatar_url or "")

    filename = "{0}{1}".format(uuid.uuid4().hex, ext)
    dest = os.path.join(AVATAR_DIR, filename)
    with open(dest, "wb") as fh:
        fh.write(data)

    profile.avatar_url = "/api/drivers/avatars/{0}".format(filename)
    db.commit()
    db.refresh(profile)
    return _serialize_profile(user, profile)


@router.delete("/me/photo", response_model=DriverProfileResponse)
def delete_my_photo(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DriverProfileResponse:
    profile = get_or_create_driver_profile(user, db)
    _remove_existing_avatar(profile.avatar_url or "")
    profile.avatar_url = ""
    db.commit()
    db.refresh(profile)
    return _serialize_profile(user, profile)


@router.get("/avatars/{filename}")
def get_avatar(filename: str) -> FileResponse:
    if not _SAFE_FILENAME_RE.match(filename):
        raise HTTPException(status_code=404, detail="Avatar not found.")
    path = os.path.join(AVATAR_DIR, filename)
    if not os.path.isfile(path):
        raise HTTPException(status_code=404, detail="Avatar not found.")
    return FileResponse(path)


@router.get("/me/escalation-status")
def get_escalation_status(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    from app.api.monitoring import alert_manager

    profile = get_or_create_driver_profile(user, db)
    return {
        "channels": alert_manager.get_channel_status(),
        "contacts_count": len(profile.emergency_contacts),
        "critical_streak_threshold": alert_manager.critical_streak_threshold,
        "critical_window_s": alert_manager.critical_window_s,
    }


@router.post("/me/test-escalation")
def test_emergency_escalation(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Send a clearly labeled test alert to the driver's saved emergency contacts."""
    from app.api.monitoring import alert_manager
    from app.risk_engine import TriggeredRiskEvent

    profile = get_or_create_driver_profile(user, db)
    if not profile.emergency_contacts:
        raise HTTPException(
            status_code=400,
            detail="Add at least one emergency contact with phone or email first.",
        )

    contacts = [
        {
            "name": c.name,
            "phone": c.phone,
            "email": c.email,
            "priority": c.priority,
        }
        for c in profile.emergency_contacts
    ]
    test_event = TriggeredRiskEvent(
        category="cardiac_distress",
        severity="CRITICAL",
        risk_score=95.0,
        confidence=1.0,
        duration_seconds=5.0,
        summary="TEST Emergency Escalation Alert (triggered manually from Profile)",
        explanation={"test": True},
        disclaimer="This is a manual test notification from AI Driver Monitoring.",
    )
    out = alert_manager.dispatch(
        test_event,
        driver_name=user.full_name,
        emergency_contacts=contacts,
        session_key="test-{0}".format(profile.id),
        vehicle_id=profile.vehicle_id,
        driver_phone=profile.phone,
        force_escalate=True,
    )
    return {
        "escalation_status": out["escalation_status"],
        "delivery_logs": out["delivery_logs"],
        "message": out["message"],
    }


@router.post("/me/contacts", response_model=EmergencyContactResponse, status_code=status.HTTP_201_CREATED)
def add_emergency_contact(
    payload: EmergencyContactCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EmergencyContactResponse:
    profile = get_or_create_driver_profile(user, db)
    contact = EmergencyContact(
        driver_id=profile.id,
        name=payload.name.strip(),
        relationship=payload.relationship.strip(),
        phone=payload.phone.strip(),
        email=payload.email.strip(),
        priority=payload.priority,
    )
    db.add(contact)
    db.commit()
    db.refresh(contact)
    return EmergencyContactResponse.from_orm(contact)


@router.delete("/me/contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_emergency_contact(
    contact_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    profile = get_or_create_driver_profile(user, db)
    contact = (
        db.query(EmergencyContact)
        .filter(
            EmergencyContact.id == contact_id,
            EmergencyContact.driver_id == profile.id,
        )
        .first()
    )
    if not contact:
        raise HTTPException(status_code=404, detail="Emergency contact not found.")
    db.delete(contact)
    db.commit()


@router.get("/", response_model=List[Dict[str, Any]])
def list_all_drivers(
    _admin: User = Depends(require_admin), db: Session = Depends(get_db)
) -> List[Dict[str, Any]]:
    rows = db.query(User, DriverProfile).join(
        DriverProfile, DriverProfile.user_id == User.id
    ).all()
    output: List[Dict[str, Any]] = []
    for user, profile in rows:
        incident_count = (
            db.query(func.count(Incident.id))
            .filter(Incident.driver_id == profile.id)
            .scalar()
            or 0
        )
        session_count = (
            db.query(func.count(MonitoringSession.id))
            .filter(MonitoringSession.driver_id == profile.id)
            .scalar()
            or 0
        )
        high_alerts = (
            db.query(func.count(Incident.id))
            .filter(
                Incident.driver_id == profile.id,
                Incident.severity.in_(["HIGH", "CRITICAL"]),
            )
            .scalar()
            or 0
        )
        output.append(
            {
                "driver_id": profile.id,
                "user_id": user.id,
                "full_name": user.full_name,
                "email": user.email,
                "role": user.role,
                "vehicle_id": profile.vehicle_id,
                "license_number": profile.license_number,
                "avatar_url": profile.avatar_url or "",
                "sessions": session_count,
                "incidents": incident_count,
                "high_critical_alerts": high_alerts,
                "is_active": user.is_active,
            }
        )
    return output
