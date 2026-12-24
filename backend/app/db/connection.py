from __future__ import annotations

from typing import Generator

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker

from app.config import settings

_connect_args = {}
if settings.database_url.startswith("sqlite"):
    _connect_args = {"check_same_thread": False}

engine = create_engine(
    settings.database_url,
    connect_args=_connect_args,
    pool_pre_ping=True,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db() -> Generator:
    """FastAPI dependency providing a scoped SQLAlchemy session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _ensure_migrations() -> None:
    """Apply lightweight additive column migrations on existing databases."""
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    if "driver_profiles" in tables:
        columns = {col["name"] for col in inspector.get_columns("driver_profiles")}
        if "avatar_url" not in columns:
            with engine.begin() as conn:
                conn.execute(
                    text(
                        "ALTER TABLE driver_profiles "
                        "ADD COLUMN avatar_url VARCHAR(255) NOT NULL DEFAULT ''"
                    )
                )
    if "users" in tables:
        user_cols = {col["name"] for col in inspector.get_columns("users")}
        if "two_factor_enabled" not in user_cols:
            with engine.begin() as conn:
                conn.execute(
                    text(
                        "ALTER TABLE users "
                        "ADD COLUMN two_factor_enabled BOOLEAN NOT NULL DEFAULT 0"
                    )
                )


def init_db() -> None:
    """Create database tables if they do not yet exist and ensure new columns."""
    from app.db import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _ensure_migrations()
