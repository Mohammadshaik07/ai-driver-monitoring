"""Alcohol-related impairment risk detector (YOLO containers + behavioural cues).

Supports two real YOLOv8/YOLO11 inference backends:
1. OpenCV DNN ONNX backend (`ml/weights/yolov8n.onnx` / `alcohol_yolov8n.onnx`) —
   fast pure-OpenCV C++ inference requiring NO PyTorch DLLs (works reliably even
   when Windows Application Control blocks `torch/_C.pyd`).
2. Ultralytics PyTorch backend (`ml/weights/*.pt`) — used automatically when
   PyTorch + Ultralytics are loadable.

IMPORTANT ETHICAL & TECHNICAL NOTE:
A vision system CANNOT confirm alcohol consumption or measure blood alcohol
concentration (BAC). This module fuses visible container detections with
behavioural head-sway indicators and labels outputs as *suspected impairment risk*.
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

# Standard COCO 80-class names relevant to container detection
COCO_CONTAINER_IDS = {
    39: "bottle",
    40: "wine glass",
    41: "cup",
}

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
    """Detects visible containers via YOLOv8/YOLO11 (PyTorch or OpenCV ONNX) and fuses sway cues."""

    def __init__(
        self,
        custom_model_path: str = "ml/weights/alcohol_yolov8n.pt",
        fallback_model_path: str = "ml/weights/yolov8n.pt",
        confidence_threshold: float = 0.35,
        load_model: bool = True,
    ) -> None:
        self.custom_model_path = custom_model_path
        self.fallback_model_path = fallback_model_path
        self.confidence_threshold = confidence_threshold

        self._model = None
        self._onnx_net = None
        self._onnx_input_size = 640
        self.yolo_available = False
        self.yolo_backend = "unavailable"
        self.active_model_path = ""
        self.init_message = ""

        if load_model:
            repo_root = os.path.abspath(
                os.path.join(os.path.dirname(__file__), "../../../")
            )

            # 1. Try Ultralytics PyTorch (.pt) first if available
            if _HAS_ULTRALYTICS:
                pt_candidates = [
                    (custom_model_path, "ultralytics_yolo_custom"),
                    ("ml/weights/alcohol_yolov8n.pt", "ultralytics_yolov8_custom"),
                    ("ml/weights/alcohol_yolo11n.pt", "ultralytics_yolo11_custom"),
                    (fallback_model_path, "ultralytics_yolo_coco"),
                    ("ml/weights/yolov8n.pt", "ultralytics_yolov8_coco"),
                    ("ml/weights/yolo11n.pt", "ultralytics_yolo11_coco"),
                ]
                for raw_path, b_name in pt_candidates:
                    resolved = self._resolve_file(raw_path, repo_root)
                    if not resolved:
                        continue
                    try:
                        self._model = YOLO(resolved)
                        self.yolo_available = True
                        self.yolo_backend = b_name
                        self.active_model_path = os.path.basename(resolved)
                        self.init_message = "YOLOv8 active ({0}).".format(
                            self.active_model_path
                        )
                        break
                    except Exception as exc:
                        self.init_message = "PyTorch YOLO load failed: {0}".format(exc)

            # 2. Fallback to pure-OpenCV DNN ONNX (works even when PyTorch DLLs are blocked!)
            if not self.yolo_available:
                onnx_candidates = [
                    ("ml/weights/alcohol_yolov8n.onnx", "opencv_dnn_yolov8_custom"),
                    ("ml/weights/alcohol_yolo11n.onnx", "opencv_dnn_yolo11_custom"),
                    ("ml/weights/yolov8n.onnx", "opencv_dnn_yolov8_coco"),
                    ("ml/weights/yolo11n.onnx", "opencv_dnn_yolo11_coco"),
                ]
                for raw_path, b_name in onnx_candidates:
                    resolved = self._resolve_file(raw_path, repo_root)
                    if not resolved:
                        continue
                    try:
                        import cv2

                        self._onnx_net = cv2.dnn.readNetFromONNX(resolved)
                        self.yolo_available = True
                        self.yolo_backend = b_name
                        self.active_model_path = os.path.basename(resolved)
                        self.init_message = "YOLOv8 ONNX active via OpenCV DNN ({0}).".format(
                            self.active_model_path
                        )
                        break
                    except Exception as exc:
                        self.init_message = "OpenCV ONNX load failed: {0}".format(exc)

            if not self.yolo_available and not self.init_message:
                self.init_message = (
                    "No YOLO weights found in ml/weights/. Add yolov8n.onnx (recommended) "
                    "or yolov8n.pt for real container detection."
                )

        self._pose_window: Deque[Tuple[float, float, float, float]] = deque()
        self._nose_x_window: Deque[Tuple[float, float]] = deque()
        self._container_hits: Deque[float] = deque()
        self._yolo_frame_counter: int = 0
        self._yolo_stride: int = 3
        self._last_yolo_detections: List[ObjectDetection] = []

    @staticmethod
    def _resolve_file(raw_path: str, repo_root: str) -> str:
        if not raw_path:
            return ""
        if os.path.isfile(raw_path):
            return raw_path
        joined = os.path.join(repo_root, raw_path)
        if os.path.isfile(joined):
            return joined
        return ""

    def reset(self) -> None:
        self._pose_window.clear()
        self._nose_x_window.clear()
        self._container_hits.clear()
        self._yolo_frame_counter = 0
        self._last_yolo_detections = []

    def _run_onnx_yolov8(self, frame_bgr: Any) -> List[ObjectDetection]:
        """Run YOLOv8 ONNX inference through OpenCV DNN (handles (1, 84, 8400) layout)."""
        import cv2
        import numpy as np

        height, width = frame_bgr.shape[:2]
        inp = self._onnx_input_size

        # Letterbox resize to preserve aspect ratio
        scale = min(float(inp) / float(width), float(inp) / float(height))
        new_w = int(round(width * scale))
        new_h = int(round(height * scale))
        resized = cv2.resize(frame_bgr, (new_w, new_h), interpolation=cv2.INTER_LINEAR)
        canvas = np.full((inp, inp, 3), 114, dtype=np.uint8)
        pad_x = (inp - new_w) // 2
        pad_y = (inp - new_h) // 2
        canvas[pad_y : pad_y + new_h, pad_x : pad_x + new_w] = resized

        blob = cv2.dnn.blobFromImage(
            canvas, scalefactor=1.0 / 255.0, size=(inp, inp), swapRB=True, crop=False
        )
        self._onnx_net.setInput(blob)
        output = self._onnx_net.forward()

        # Standard YOLOv8 ONNX output shape: (1, 4 + num_classes, num_anchors)
        preds = np.squeeze(output, axis=0) if output.ndim == 3 else output
        if preds.shape[0] < preds.shape[1]:
            preds = preds.T  # -> (num_anchors, 4 + num_classes)

        num_cols = preds.shape[1]
        if num_cols <= 4:
            return []

        boxes_xywh: List[List[float]] = []
        scores: List[float] = []
        labels: List[str] = []

        # If COCO 80-class model (84 cols), inspect container class IDs directly
        if num_cols == 84:
            target_items = list(COCO_CONTAINER_IDS.items())
            for row in preds:
                cls_scores = row[4:]
                best_cls = -1
                best_conf = self.confidence_threshold
                best_label = ""
                for cid, cname in target_items:
                    score = float(cls_scores[cid])
                    if score >= best_conf:
                        best_conf = score
                        best_cls = cid
                        best_label = cname
                if best_cls == -1:
                    continue
                cx, cy, bw, bh = float(row[0]), float(row[1]), float(row[2]), float(row[3])
                x1 = cx - bw / 2.0
                y1 = cy - bh / 2.0
                boxes_xywh.append([x1, y1, bw, bh])
                scores.append(best_conf)
                labels.append(best_label)
        else:
            # Custom alcohol-container ONNX export (all classes are container targets)
            for row in preds:
                cls_scores = row[4:]
                best_idx = int(np.argmax(cls_scores))
                best_conf = float(cls_scores[best_idx])
                if best_conf < self.confidence_threshold:
                    continue
                cx, cy, bw, bh = float(row[0]), float(row[1]), float(row[2]), float(row[3])
                boxes_xywh.append([cx - bw / 2.0, cy - bh / 2.0, bw, bh])
                scores.append(best_conf)
                labels.append("alcohol_container")

        if not boxes_xywh:
            return []

        indices = cv2.dnn.NMSBoxes(
            boxes_xywh, scores, self.confidence_threshold, 0.45
        )
        detections: List[ObjectDetection] = []
        if indices is None or len(indices) == 0:
            return []

        for idx in np.array(indices).flatten():
            x1_pad, y1_pad, bw, bh = boxes_xywh[int(idx)]
            x1 = (x1_pad - pad_x) / scale
            y1 = (y1_pad - pad_y) / scale
            x2 = (x1_pad + bw - pad_x) / scale
            y2 = (y1_pad + bh - pad_y) / scale
            detections.append(
                ObjectDetection(
                    label=labels[int(idx)],
                    confidence=round(float(scores[int(idx)]), 3),
                    bbox_norm=[
                        round(max(0.0, min(1.0, x1 / float(width))), 4),
                        round(max(0.0, min(1.0, y1 / float(height))), 4),
                        round(max(0.0, min(1.0, x2 / float(width))), 4),
                        round(max(0.0, min(1.0, y2 / float(height))), 4),
                    ],
                )
            )
        return detections

    def evaluate_signals(
        self,
        container_detections: List[ObjectDetection],
        pose: Optional[Tuple[float, float, float]],
        nose_x_norm: Optional[float],
        timestamp: float,
        is_fresh_yolo: bool = True,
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

        # Require high confidence (>=0.48) OR multi-frame confirmation to cut glare false positives
        has_any = len(container_detections) > 0
        has_high_conf = any(d.confidence >= 0.48 for d in container_detections)
        container_detected = has_high_conf or (has_any and len(self._container_hits) >= 1)
        if is_fresh_yolo and has_any:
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
        """Run YOLO container detection on an adaptive stride and fuse with sway stream."""
        detections: List[ObjectDetection] = []
        is_fresh_yolo = False
        if self.yolo_available:
            # Adaptive stride: run every 2nd frame when a container was just seen, else every 3rd
            active_stride = 2 if self._last_yolo_detections else self._yolo_stride
            run_now = (self._yolo_frame_counter % active_stride) == 0
            self._yolo_frame_counter += 1
            if run_now:
                is_fresh_yolo = True
                if self._model is not None:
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
                elif self._onnx_net is not None:
                    detections = self._run_onnx_yolov8(frame_bgr)
                self._last_yolo_detections = detections
            else:
                detections = self._last_yolo_detections

        return self.evaluate_signals(
            detections, pose, nose_x_norm, timestamp, is_fresh_yolo=is_fresh_yolo
        )
