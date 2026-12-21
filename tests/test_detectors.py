from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../backend")))

from app.detectors.alcohol import AlcoholRiskDetector, ObjectDetection  # noqa: E402
from app.detectors.distress import DistressDetector  # noqa: E402
from app.detectors.drowsiness import DrowsinessDetector  # noqa: E402


def test_drowsiness_detector_reports_unavailable_honestly_without_mediapipe():
    det = DrowsinessDetector(use_mediapipe=False)
    assert det.available is False
    assert det.backend == "unavailable"


def test_alcohol_detector_multi_indicator_fusion():
    det = AlcoholRiskDetector(load_model=False)
    assert det.yolo_available is False

    # Container only -> container_only classification
    res_container = det.evaluate_signals(
        container_detections=[ObjectDetection("bottle", 0.81, [0.1, 0.2, 0.2, 0.5])],
        pose=(0.0, 1.0, 0.0),
        nose_x_norm=0.5,
        timestamp=1.0,
    )
    assert res_container.classification == "container_only"

    # Feed erratic swaying poses + container -> suspected_impairment
    poses = [(-22.0, 2.0, -16.0), (22.0, -2.0, 16.0)] * 4
    res_final = None
    for i, p in enumerate(poses):
        res_final = det.evaluate_signals(
            container_detections=[ObjectDetection("beer_bottle", 0.77, [0.1, 0.2, 0.2, 0.5])],
            pose=p,
            nose_x_norm=0.35 if i % 2 == 0 else 0.65,
            timestamp=2.0 + i,
        )
    assert res_final is not None
    assert res_final.classification == "suspected_impairment"
    assert res_final.abnormal_behaviour is True


def test_distress_detector_head_droop_and_unresponsiveness():
    det = DistressDetector(pitch_droop_deg=26.0, unresponsiveness_seconds=5.0)
    last = None
    for t in range(0, 7):
        last = det.detect(
            face_detected=True,
            nose_tip_norm=(0.5, 0.55),
            pitch=32.0,
            roll=2.0,
            eyes_closed=True,
            timestamp=float(t),
        )
    assert last is not None
    assert last.sustained_head_droop is True
    assert last.visual_unresponsiveness is True
    assert last.distress_flag is True


def test_distress_detector_missing_face_is_not_distress():
    det = DistressDetector()
    res = det.detect(
        face_detected=False,
        nose_tip_norm=None,
        pitch=None,
        roll=None,
        eyes_closed=False,
        timestamp=1.0,
    )
    assert res.distress_flag is False
