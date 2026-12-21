"""Seed helper for default development accounts (admin & demo driver).

Creates accounts only if they do not already exist. Does NOT fabricate any
AI detection incidents or fake model benchmark numbers.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.db.models import DriverProfile, EmergencyContact, User
from app.security import hash_password


def seed_default_users(db: Session) -> None:
    admin_email = "admin@dms.local"
    if not db.query(User).filter(User.email == admin_email).first():
        admin = User(
            email=admin_email,
            password_hash=hash_password("Admin@123"),
            full_name="System Administrator",
            role="admin",
            is_active=True,
        )
        db.add(admin)
        db.flush()
        db.add(
            DriverProfile(
                user_id=admin.id,
                license_number="ADM-0001",
                vehicle_id="FLEET-HQ",
                phone="+910000000000",
            )
        )

    driver_email = "driver@dms.local"
    if not db.query(User).filter(User.email == driver_email).first():
        driver_user = User(
            email=driver_email,
            password_hash=hash_password("Driver@123"),
            full_name="Arjun Kumar (Demo Driver)",
            role="driver",
            is_active=True,
        )
        db.add(driver_user)
        db.flush()
        profile = DriverProfile(
            user_id=driver_user.id,
            license_number="DL-2026-0412",
            vehicle_id="VEH-104",
            phone="+919876543210",
            baseline_ear=0.28,
            alert_sensitivity="standard",
        )
        db.add(profile)
        db.flush()
        db.add(
            EmergencyContact(
                driver_id=profile.id,
                name="Priya Kumar",
                relationship="Family",
                phone="+919876543211",
                email="emergency@dms.local",
                priority=1,
            )
        )

    db.commit()
