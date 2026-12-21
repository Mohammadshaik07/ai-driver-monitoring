"""Alcohol-related impairment risk detector (YOLO containers + behavioural cues).

IMPORTANT ETHICAL & TECHNICAL NOTE:
A vision system CANNOT confirm alcohol consumption or measure blood alcohol
concentration (BAC). This module fuses:
1. Visible container detections from YOLOv8/YOLO11 (custom alcohol classes or
   COCO container classes such as bottle / wine glass / cup).
2. Behavioural head-sway and lateral-drift indicators derived from facial pose.
All outputs are explicitly labeled as *suspected impairment risk*.
"""
from __future__ import annotations

import os
from collections import deque
from dataclasses import asdict, dataclass, field
from typing import Any, Deque, Dict, List, Optional, Tuple

from app.detectors import ALCOHOL_DISCLAIMER
from app.detectors.geometry import compute_sway_metrics

try:
    from ultralytics import YOLO  # type: ignore

    _HAS_ULTRALYTICS = True
except Exception:
    YOLO = None
    _HAS_ULTRALYTICS = False

# Container class names recognised from standard COCO and custom-trained weights
CONTAINER_CLASS_NAMES = {
    "bottle",
    "wine glass",
    "cup",
    "beer_bottle",
    "beer_can",
    "wine_bottle",
    "liquor_bottle",
    "alcohol_bottle",
    "alcohol_can",
    "can",
}


@dataclass
class ObjectDetection:
    label: str
    confidence: float
    bbox_norm: List[float]  # [x1, y1, x2, y2]

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class AlcoholRiskResult:
    yolo_backend: str = "unavailable"
    yolo_available: bool = False
    model_path: str = ""
    container_detected: bool = False
    container_count_30s: int = 0
    detections: List[Dict[str, Any]] = field(default_factory=list)
    sway_score: float = 0.0
    yaw_std: float = 0.0
    roll_std: float = 0.0
    lateral_drift_std: float = 0.0
    abnormal_behaviour: bool = False
    indicator_count: int = 0
    classification: str = "no_risk_detected"  # no_risk_detected | container_only | suspected_impairment
    disclaimer: str = ALCOHOL_DISCLAIMER
    notes: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class AlcoholRiskDetector:
    """Detects visible containers via YOLO and fuses pose-sway cues."""

    def __init__(
        self,
        custom_model_path: str = "ml/weights/alcohol_yolo11n.pt",
        fallback_model_path: str = "ml/weights/yolo11n.pt",
        confidence_threshold: float = 0.40,
        load_model: bool = True,
    ) -> None:
        self.custom_model_path = custom_model_path
        self.fallback_model_path = fallback_model_path
        self.confidence_threshold = confidence_threshold

        self._model = None
        self.yolo_available = False
        self.yolo_backend = "unavailable"
        self.active_model_path = ""
        self.init_message = ""

        if load_model and _HAS_ULTRALYTICS:
            candidate = ""
            if os.path.isfile(custom_model_path):
                candidate = custom_model_path
                backend_name = "ultralytics_yolo_custom"
            elif os.path.isfile(fallback_model_path):
                candidate = fallback_model_path
                backend_name = "ultralytics_yolo_coco"
            else:
                backend_name = "unavailable"
                self.init_message = (
                    "No YOLO weight file found at '{0}' or '{1}'. "
                    "Train or download weights into ml/weights/."
                ).format(custom_model_path, fallback_model_path)

            if candidate:
                try:
                    self._model = YOLO(candidate)
                    self.yolo_available = True
                    self.yolo_backend = backend_name
                    self.active_model_path = candidate
                    self.init_message = "Loaded YOLO weights from {0}".format(candidate)
                except Exception as exc:
                    self.init_message = "Failed to load YOLO weights: {0}".format(exc)
        elif not _HAS_ULTRALYTICS:
            self.init_message = (
                "Ultralytics YOLO not installed in this Python runtime. "
                "Install requirements.txt on Python 3.10/3.11 for real container detection."
            )

        self._pose_window: Deque[Tuple[float, float, float, float]] = deque()
        self._nose_x_window: Deque[Tuple[float, float]] = deque()
        self._container_hits: Deque[float] = deque()

    def reset(self) -> None:
        self._pose_window.clear()
        self._nose_x_window.clear()
        self._container_hits.clear()

    def evaluate_signals(
        self,
        container_detections: List[ObjectDetection],
        pose: Optional[Tuple[float, float, float]],
        nose_x_norm: Optional[float],
        timestamp: float,
    ) -> AlcoholRiskResult:
        """Fuse container sightings with pose-sway indicators (unit-testable)."""
        cutoff_30s = timestamp - 30.0
        cutoff_15s = timestamp - 15.0

        if pose is not None:
            yaw, pitch, roll = pose
            self._pose_window.append((timestamp, yaw, pitch, roll))
        while self._pose_window and self._pose_window[0][0] < cutoff_15s:
            self._pose_window.popleft()

        if nose_x_norm is not None:
            self._nose_x_window.append((timestamp, nose_x_norm))
        while self._nose_x_window and self._nose_x_window[0][0] < cutoff_15s:
            self._nose_x_window.popleft()

        container_detected = len(container_detections) > 0
        if container_detected:
            self._container_hits.append(timestamp)
        while self._container_hits and self._container_hits[0] < cutoff_30s:
            self._container_hits.popleft()

        pose_only = [(y, p, r) for _ts, y, p, r in self._pose_window]
        nose_only = [x for _ts, x in self._nose_x_window]
        sway = compute_sway_metrics(pose_only, nose_only)

        abnormal_behaviour = sway["sway_score"] >= 0.55
        indicator_count = 0
        if container_detected or len(self._container_hits) >= 3:
            indicator_count += 1
        if abnormal_behaviour:
            indicator_count += 1
        if sway["roll_std"] >= 10.0:
            indicator_count += 1

        if indicator_count >= 2:
            classification = "suspected_impairment"
        elif container_detected:
            classification = "container_only"
        else:
            classification = "no_risk_detected"

        return AlcoholRiskResult(
            yolo_backend=self.yolo_backend,
            yolo_available=self.yolo_available,
            model_path=self.active_model_path,
            container_detected=container_detected,
            container_count_30s=len(self._container_hits),
            detections=[d.to_dict() for d in container_detections],
            sway_score=sway["sway_score"],
            yaw_std=sway["yaw_std"],
            roll_std=sway["roll_std"],
            lateral_drift_std=sway["lateral_drift_std"],
            abnormal_behaviour=abnormal_behaviour,
            indicator_count=indicator_count,
            classification=classification,
            disclaimer=ALCOHOL_DISCLAIMER,
            notes=self.init_message if not self.yolo_available else "",
        )

    def detect(
        self,
        frame_bgr: Any,
        pose: Optional[Tuple[float, float, float]],
        nose_x_norm: Optional[float],
        timestamp: float,
    ) -> AlcoholRiskResult:
        """Run YOLO container detection and fuse with driver pose-sway stream."""
        detections: List[ObjectDetection] = []
        if self.yolo_available and self._model is not None:
            height, width = frame_bgr.shape[:2]
            results = self._model.predict(
                source=frame_bgr,
                conf=self.confidence_threshold,
                verbose=False,
            )
            for res in results:
                names = res.names
                boxes = res.boxes
                if boxes is None:
                    continue
                for box in boxes:
                    cls_id = int(box.cls[0].item())
                    label = str(names.get(cls_id, "")).lower()
                    if label not in CONTAINER_CLASS_NAMES:
                        continue
                    conf = float(box.conf[0].item())
                    x1, y1, x2, y2 = box.xyxy[0].tolist()
                    detections.append(
                        ObjectDetection(
                            label=label,
                            confidence=round(conf, 3),
                            bbox_norm=[
                                round(max(0.0, x1 / float(width)), 4),
                                round(max(0.0, y1 / float(height)), 4),
                                round(min(1.0, x2 / float(width)), 4),
                                round(min(1.0, y2 / float(height)), 4),
                            ],
                        )
                    )

        return self.evaluate_signals(detections, pose, nose_x_norm, timestamp)
