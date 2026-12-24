"""Frame processing orchestrator combining CV detectors, FPS tracking, and RiskEngine."""
from __future__ import annotations

import base64
import time
from collections import deque
from typing import Any, Deque, Dict, Optional

import cv2
import numpy as np

from app.config import settings
from app.detectors.alcohol import AlcoholRiskDetector
from app.detectors.distress import DistressDetector
from app.detectors.drowsiness import DrowsinessDetector
from app.detectors.enhancement import enhance_low_light_frame
from app.detectors.geometry import analyze_lighting_quality
from app.risk_engine import RiskConfig, RiskEngine


def decode_base64_image(image_base64: str) -> np.ndarray:
    """Decode a base64 JPEG/PNG string (with optional data URI prefix) to BGR ndarray."""
    data = image_base64
    if "," in data and data.strip().startswith("data:"):
        data = data.split(",", 1)[1]
    raw_bytes = base64.b64decode(data)
    np_arr = np.frombuffer(raw_bytes, dtype=np.uint8)
    frame = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
    if frame is None:
        raise ValueError("Unable to decode image bytes into a valid OpenCV frame.")
    return frame


class MonitoringPipeline:
    """Coordinates drowsiness, alcohol-risk, distress detectors, and RiskEngine."""

    def __init__(self) -> None:
        self.drowsiness = DrowsinessDetector(
            ear_threshold=settings.ear_threshold,
            mar_threshold=settings.mar_threshold,
            head_pitch_drop_deg=settings.head_pitch_drop_deg,
        )
        self.alcohol = AlcoholRiskDetector(
            custom_model_path=settings.alcohol_yolo_model_path,
            fallback_model_path=settings.yolo_model_path,
            confidence_threshold=settings.yolo_confidence,
        )
        self.distress = DistressDetector(
            pitch_droop_deg=max(18.0, min(22.0, settings.head_pitch_drop_deg)),
            roll_collapse_deg=22.0,
            unresponsiveness_seconds=min(5.0, settings.unresponsiveness_seconds),
        )
        self.risk_engine = RiskEngine(RiskConfig())
        self._frame_times: Deque[float] = deque(maxlen=30)

    def get_capabilities(self) -> Dict[str, Any]:
        return {
            "drowsiness": {
                "available": self.drowsiness.available,
                "backend": self.drowsiness.backend,
                "message": self.drowsiness.init_message,
            },
            "alcohol_risk": {
                "yolo_available": self.alcohol.yolo_available,
                "backend": self.alcohol.yolo_backend,
                "model_path": self.alcohol.active_model_path,
                "message": self.alcohol.init_message,
            },
            "cardiac_distress": {
                "available": self.drowsiness.available,
                "backend": "mediapipe_pose_dynamics"
                if self.drowsiness.available
                else "awaiting_landmark_backend",
                "message": (
                    "Posture dynamics active."
                    if self.drowsiness.available
                    else "Requires MediaPipe Face Mesh landmark stream."
                ),
            },
            "privacy": {
                "store_raw_video": settings.store_raw_video,
                "store_incident_snapshots": settings.store_incident_snapshots,
            },
        }

    def apply_driver_calibration(
        self,
        baseline_ear: float = 0.28,
        alert_sensitivity: str = "standard",
    ) -> None:
        """Apply driver-specific EAR threshold & alert sensitivity multiplier."""
        calibrated_ear = max(0.16, min(0.28, float(baseline_ear) * 0.78))
        self.drowsiness.ear_threshold = round(calibrated_ear, 3)

        mult_map = {"low": 0.8, "standard": 1.0, "high": 1.2}
        self.risk_engine.config.sensitivity_multiplier = mult_map.get(
            str(alert_sensitivity).lower(), 1.0
        )

    def reset_session(self, session_key: str) -> None:
        self.drowsiness.reset()
        self.alcohol.reset()
        self.distress.reset()
        self.risk_engine.reset_session(session_key)

    def analyze_frame(
        self,
        frame_bgr: np.ndarray,
        session_key: str = "default",
        timestamp: Optional[float] = None,
    ) -> Dict[str, Any]:
        start_wall = time.perf_counter()
        ts = timestamp if timestamp is not None else time.time()

        lighting_raw = analyze_lighting_quality(frame_bgr)
        proc_frame, lighting = enhance_low_light_frame(frame_bgr, lighting_raw)
        drowsy_res = self.drowsiness.detect(proc_frame, ts)

        pose: Optional[tuple] = None
        if drowsy_res.yaw is not None and drowsy_res.pitch is not None and drowsy_res.roll is not None:
            pose = (drowsy_res.yaw, drowsy_res.pitch, drowsy_res.roll)
        nose_x = drowsy_res.nose_tip_norm[0] if drowsy_res.nose_tip_norm else None

        alcohol_res = self.alcohol.detect(proc_frame, pose, nose_x, ts)
        distress_res = self.distress.detect(
            face_detected=drowsy_res.face_detected,
            nose_tip_norm=drowsy_res.nose_tip_norm,
            pitch=drowsy_res.pitch,
            roll=drowsy_res.roll,
            eyes_closed=drowsy_res.eyes_closed,
            timestamp=ts,
        )

        assessment = self.risk_engine.evaluate(
            session_key=session_key,
            drowsiness=drowsy_res.to_dict(),
            alcohol=alcohol_res.to_dict(),
            distress=distress_res.to_dict(),
            timestamp=ts,
        )

        elapsed_ms = (time.perf_counter() - start_wall) * 1000.0
        self._frame_times.append(elapsed_ms)
        avg_ms = sum(self._frame_times) / float(len(self._frame_times))
        fps = (1000.0 / avg_ms) if avg_ms > 1e-3 else 0.0

        return {
            "timestamp": ts,
            "inference_ms": round(elapsed_ms, 2),
            "fps": round(fps, 1),
            "lighting": lighting,
            "drowsiness": drowsy_res.to_dict(),
            "alcohol_risk": alcohol_res.to_dict(),
            "cardiac_distress": distress_res.to_dict(),
            "risk": assessment.to_dict(),
        }
