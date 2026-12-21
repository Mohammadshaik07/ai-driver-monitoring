"""FastAPI application entry point for AI Driver Monitoring."""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import auth, drivers, incidents, monitoring
from app.config import settings
from app.db.connection import SessionLocal, init_db
from app.db.seed import seed_default_users


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        seed_default_users(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    lifespan=lifespan,
    description=(
        "Hybrid multi-model AI Driver Monitoring system using MediaPipe Face Mesh "
        "(EAR/MAR/head pose), YOLOv8/YOLO11 (container detection), temporal posture "
        "unresponsiveness analysis, and explainable risk scoring."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["System"])
def health_check() -> dict:
    return {
        "status": "ok",
        "app": settings.app_name,
        "version": settings.app_version,
        "privacy_store_raw_video": settings.store_raw_video,
    }


app.include_router(auth.router)
app.include_router(drivers.router)
app.include_router(incidents.router)
app.include_router(monitoring.router)
