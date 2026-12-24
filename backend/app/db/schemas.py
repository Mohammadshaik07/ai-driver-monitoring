from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class UserRegisterRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    full_name: str = Field(..., min_length=2, max_length=150)
    role: str = Field(default="driver")  # driver | admin
    license_number: str = ""
    vehicle_id: str = ""
    phone: str = ""


class UserLoginRequest(BaseModel):
    email: str
    password: str


class UserResponse(BaseModel):
    id: int
    email: str
    full_name: str
    role: str
    is_active: bool
    two_factor_enabled: bool = False
    created_at: datetime

    class Config:
        from_attributes = True


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class Verify2FARequest(BaseModel):
    challenge_token: str
    code: str = Field(..., min_length=6, max_length=6)


class Resend2FARequest(BaseModel):
    challenge_token: str


class ConfirmEnable2FARequest(BaseModel):
    code: str = Field(..., min_length=6, max_length=6)


class Disable2FARequest(BaseModel):
    password: str = Field(..., min_length=1)


class ForgotPasswordRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)


class ResetPasswordRequest(BaseModel):
    challenge_token: str
    code: str = Field(..., min_length=6, max_length=6)
    new_password: str = Field(..., min_length=6, max_length=128)


class DriverProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    license_number: Optional[str] = None
    vehicle_id: Optional[str] = None
    phone: Optional[str] = None
    baseline_ear: Optional[float] = Field(default=None, ge=0.12, le=0.45)
    alert_sensitivity: Optional[str] = None


class EmergencyContactCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    relationship: str = "Family"
    phone: str = ""
    email: str = ""
    priority: int = Field(default=1, ge=1, le=5)


class EmergencyContactResponse(BaseModel):
    id: int
    driver_id: int
    name: str
    relationship: str
    phone: str
    email: str
    priority: int

    class Config:
        from_attributes = True


class DriverProfileResponse(BaseModel):
    id: int
    user_id: int
    email: str
    full_name: str
    role: str
    license_number: str
    vehicle_id: str
    phone: str
    baseline_ear: float
    alert_sensitivity: str
    avatar_url: str = ""
    emergency_contacts: List[EmergencyContactResponse] = []


class IncidentCreate(BaseModel):
    session_id: Optional[int] = None
    category: str
    severity: str
    risk_score: float = Field(..., ge=0.0, le=100.0)
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    duration_seconds: float = Field(default=0.0, ge=0.0)
    summary: str
    explanation: Dict[str, Any] = {}
    disclaimer: str = ""


class AlertLogResponse(BaseModel):
    id: int
    channel: str
    recipient: str
    delivery_status: str
    error_message: str
    sent_at: datetime

    class Config:
        from_attributes = True


class IncidentResponse(BaseModel):
    id: int
    session_id: Optional[int]
    driver_id: int
    category: str
    severity: str
    risk_score: float
    confidence: float
    duration_seconds: float
    summary: str
    explanation_json: str
    disclaimer: str
    acknowledged: bool
    created_at: datetime
    alert_logs: List[AlertLogResponse] = []

    class Config:
        from_attributes = True


class ModelMetricCreate(BaseModel):
    model_name: str
    task: str
    version: str = "v1"
    precision: Optional[float] = None
    recall: Optional[float] = None
    f1_score: Optional[float] = None
    map50: Optional[float] = None
    map50_95: Optional[float] = None
    inference_ms: Optional[float] = None
    fps: Optional[float] = None
    dataset_name: str = ""
    lighting_condition: str = "mixed"
    notes: str = ""


class FrameAnalyzeRequest(BaseModel):
    session_id: Optional[int] = None
    image_base64: str
    timestamp: Optional[float] = None
