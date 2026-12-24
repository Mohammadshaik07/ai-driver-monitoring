from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship as sa_relationship

from app.db.connection import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    full_name = Column(String(150), nullable=False)
    role = Column(String(32), default="driver", nullable=False)  # "driver" | "admin"
    is_active = Column(Boolean, default=True, nullable=False)
    two_factor_enabled = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    driver_profile = sa_relationship(
        "DriverProfile", back_populates="user", uselist=False, cascade="all, delete"
    )


class DriverProfile(Base):
    __tablename__ = "driver_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, nullable=False)
    license_number = Column(String(64), default="", nullable=False)
    vehicle_id = Column(String(64), default="", nullable=False)
    phone = Column(String(32), default="", nullable=False)
    baseline_ear = Column(Float, default=0.28, nullable=False)
    alert_sensitivity = Column(String(24), default="standard", nullable=False)
    avatar_url = Column(String(255), default="", nullable=False)

    user = sa_relationship("User", back_populates="driver_profile")
    emergency_contacts = sa_relationship(
        "EmergencyContact", back_populates="driver", cascade="all, delete-orphan"
    )
    sessions = sa_relationship(
        "MonitoringSession", back_populates="driver", cascade="all, delete-orphan"
    )
    incidents = sa_relationship(
        "Incident", back_populates="driver", cascade="all, delete-orphan"
    )


class EmergencyContact(Base):
    __tablename__ = "emergency_contacts"

    id = Column(Integer, primary_key=True, index=True)
    driver_id = Column(Integer, ForeignKey("driver_profiles.id"), nullable=False)
    name = Column(String(120), nullable=False)
    relationship = Column(String(64), default="Family", nullable=False)
    phone = Column(String(32), default="", nullable=False)
    email = Column(String(255), default="", nullable=False)
    priority = Column(Integer, default=1, nullable=False)

    driver = sa_relationship("DriverProfile", back_populates="emergency_contacts")


class MonitoringSession(Base):
    __tablename__ = "monitoring_sessions"

    id = Column(Integer, primary_key=True, index=True)
    driver_id = Column(Integer, ForeignKey("driver_profiles.id"), nullable=False)
    started_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    ended_at = Column(DateTime, nullable=True)
    status = Column(String(24), default="active", nullable=False)  # active | completed
    avg_fps = Column(Float, default=0.0, nullable=False)
    peak_risk_score = Column(Float, default=0.0, nullable=False)
    frames_processed = Column(Integer, default=0, nullable=False)
    lighting_condition = Column(String(32), default="unknown", nullable=False)

    driver = sa_relationship("DriverProfile", back_populates="sessions")
    incidents = sa_relationship("Incident", back_populates="session")


class Incident(Base):
    __tablename__ = "incidents"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("monitoring_sessions.id"), nullable=True)
    driver_id = Column(Integer, ForeignKey("driver_profiles.id"), nullable=False)
    category = Column(String(48), index=True, nullable=False)
    # Categories: drowsiness | alcohol_risk | cardiac_distress
    severity = Column(String(24), index=True, nullable=False)
    # Severities: LOW | MEDIUM | HIGH | CRITICAL
    risk_score = Column(Float, nullable=False)
    confidence = Column(Float, default=0.0, nullable=False)
    duration_seconds = Column(Float, default=0.0, nullable=False)
    summary = Column(String(255), nullable=False)
    explanation_json = Column(Text, default="{}", nullable=False)
    disclaimer = Column(Text, default="", nullable=False)
    acknowledged = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, index=True, nullable=False)

    session = sa_relationship("MonitoringSession", back_populates="incidents")
    driver = sa_relationship("DriverProfile", back_populates="incidents")
    alert_logs = sa_relationship(
        "AlertLog", back_populates="incident", cascade="all, delete-orphan"
    )


class AlertLog(Base):
    __tablename__ = "alert_logs"

    id = Column(Integer, primary_key=True, index=True)
    incident_id = Column(Integer, ForeignKey("incidents.id"), nullable=False)
    channel = Column(String(24), nullable=False)  # in_app | audio | sms | email
    recipient = Column(String(255), default="", nullable=False)
    delivery_status = Column(String(32), nullable=False)  # sent | dry_run | failed
    error_message = Column(Text, default="", nullable=False)
    sent_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    incident = sa_relationship("Incident", back_populates="alert_logs")


class ModelMetric(Base):
    __tablename__ = "model_metrics"

    id = Column(Integer, primary_key=True, index=True)
    model_name = Column(String(80), nullable=False)
    task = Column(String(64), nullable=False)
    version = Column(String(40), default="v1", nullable=False)
    precision = Column(Float, nullable=True)
    recall = Column(Float, nullable=True)
    f1_score = Column(Float, nullable=True)
    map50 = Column(Float, nullable=True)
    map50_95 = Column(Float, nullable=True)
    inference_ms = Column(Float, nullable=True)
    fps = Column(Float, nullable=True)
    dataset_name = Column(String(120), default="", nullable=False)
    lighting_condition = Column(String(32), default="mixed", nullable=False)
    notes = Column(Text, default="", nullable=False)
    evaluated_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class EmailOTP(Base):
    __tablename__ = "email_otps"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), index=True, nullable=False)
    code_hash = Column(String(128), nullable=False)
    purpose = Column(String(32), default="login_2fa", nullable=False)  # login_2fa | enable_2fa
    attempts = Column(Integer, default=0, nullable=False)
    used = Column(Boolean, default=False, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
