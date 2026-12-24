from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import List

try:
    from dotenv import load_dotenv  # type: ignore

    _ENV_PATH = os.path.abspath(
        os.path.join(os.path.dirname(__file__), "../../.env")
    )
    load_dotenv(_ENV_PATH, override=False)
except Exception:
    pass


def _env_bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _env_float(name: str, default: float) -> float:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return float(raw)


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return int(raw)


def _env_list(name: str, default: List[str]) -> List[str]:
    raw = os.getenv(name)
    if not raw:
        return list(default)
    return [item.strip() for item in raw.split(",") if item.strip()]


@dataclass
class Settings:
    """Environment-backed application configuration."""

    app_name: str = "AI Driver Monitoring"
    app_version: str = "1.0.0"

    # Database (SQLite default for zero-config dev; supports PostgreSQL / MySQL)
    database_url: str = field(
        default_factory=lambda: os.getenv("DATABASE_URL", "sqlite:///./dms.db")
    )

    # Security
    secret_key: str = field(
        default_factory=lambda: os.getenv(
            "SECRET_KEY", "dev-only-secret-change-in-production-3f9a1c"
        )
    )
    access_token_expire_minutes: int = field(
        default_factory=lambda: _env_int("ACCESS_TOKEN_EXPIRE_MINUTES", 120)
    )
    cors_origins: List[str] = field(
        default_factory=lambda: _env_list(
            "CORS_ORIGINS", ["http://localhost:5173", "http://127.0.0.1:5173"]
        )
    )

    # AI model paths
    yolo_model_path: str = field(
        default_factory=lambda: os.getenv("YOLO_MODEL_PATH", "ml/weights/yolov8n.pt")
    )
    alcohol_yolo_model_path: str = field(
        default_factory=lambda: os.getenv(
            "ALCOHOL_YOLO_MODEL_PATH", "ml/weights/alcohol_yolov8n.pt"
        )
    )
    yolo_confidence: float = field(
        default_factory=lambda: _env_float("YOLO_CONFIDENCE", 0.35)
    )
    use_custom_eye_cnn: bool = field(
        default_factory=lambda: _env_bool("USE_CUSTOM_EYE_CNN", False)
    )
    eye_cnn_model_path: str = field(
        default_factory=lambda: os.getenv(
            "EYE_CNN_MODEL_PATH", "ml/weights/eye_state_cnn.pt"
        )
    )

    # Detection thresholds
    ear_threshold: float = field(
        default_factory=lambda: _env_float("EAR_THRESHOLD", 0.22)
    )
    mar_threshold: float = field(
        default_factory=lambda: _env_float("MAR_THRESHOLD", 0.65)
    )
    head_pitch_drop_deg: float = field(
        default_factory=lambda: _env_float("HEAD_PITCH_DROP_DEG", 22.0)
    )
    unresponsiveness_seconds: float = field(
        default_factory=lambda: _env_float("UNRESPONSIVENESS_SECONDS", 6.0)
    )

    # Privacy-by-design defaults
    store_raw_video: bool = field(
        default_factory=lambda: _env_bool("STORE_RAW_VIDEO", False)
    )
    store_incident_snapshots: bool = field(
        default_factory=lambda: _env_bool("STORE_INCIDENT_SNAPSHOTS", False)
    )
    snapshot_dir: str = field(
        default_factory=lambda: os.getenv("SNAPSHOT_DIR", "./snapshots")
    )

    # Optional external alert providers (dry-run when unset)
    twilio_account_sid: str = field(
        default_factory=lambda: os.getenv("TWILIO_ACCOUNT_SID", "")
    )
    twilio_auth_token: str = field(
        default_factory=lambda: os.getenv("TWILIO_AUTH_TOKEN", "")
    )
    twilio_from_number: str = field(
        default_factory=lambda: os.getenv("TWILIO_FROM_NUMBER", "")
    )
    smtp_host: str = field(default_factory=lambda: os.getenv("SMTP_HOST", ""))
    smtp_port: int = field(default_factory=lambda: _env_int("SMTP_PORT", 587))
    smtp_user: str = field(default_factory=lambda: os.getenv("SMTP_USER", ""))
    smtp_password: str = field(default_factory=lambda: os.getenv("SMTP_PASSWORD", ""))
    smtp_from_email: str = field(
        default_factory=lambda: os.getenv("SMTP_FROM_EMAIL", "")
    )


settings = Settings()
