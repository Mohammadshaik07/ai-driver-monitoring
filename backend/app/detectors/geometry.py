"""Pure geometric and image-quality helpers for driver monitoring.

Works with NumPy and OpenCV across Python 3.7+ with zero MediaPipe/PyTorch dependency.
"""
from __future__ import annotations

import math
import statistics
from typing import Dict, List, Optional, Sequence, Tuple

# Standard MediaPipe Face Mesh landmark indices (468-point topology)
LEFT_EYE_INDICES = (33, 160, 158, 133, 153, 144)
RIGHT_EYE_INDICES = (362, 385, 387, 263, 373, 380)

# 8-point mouth topology: (left_corner, top1, top2, top3, right_corner, bot3, bot2, bot1)
MOUTH_INDICES = (61, 81, 13, 311, 291, 402, 14, 178)

# 6 canonical landmarks for solvePnP head pose estimation:
# nose tip, chin, left eye outer corner, right eye outer corner, left mouth corner, right mouth corner
HEAD_POSE_INDICES = (1, 152, 33, 263, 61, 291)

MODEL_3D_FACE_POINTS = (
    (0.0, 0.0, 0.0),          # Nose tip
    (0.0, -330.0, -65.0),     # Chin
    (-225.0, 170.0, -135.0),  # Left eye outer corner
    (225.0, 170.0, -135.0),   # Right eye outer corner
    (-150.0, -150.0, -125.0), # Left mouth corner
    (150.0, -150.0, -125.0),  # Right mouth corner
)


def euclidean_distance(
    p1: Sequence[float], p2: Sequence[float]
) -> float:
    """Compute 2D Euclidean distance between two points."""
    dx = float(p1[0]) - float(p2[0])
    dy = float(p1[1]) - float(p2[1])
    return math.sqrt(dx * dx + dy * dy)


def compute_ear(eye_points: Sequence[Sequence[float]]) -> float:
    """Compute Eye Aspect Ratio (EAR) from 6 ordered eye landmarks.

    Order: [p1 (left corner), p2 (top-left), p3 (top-right),
            p4 (right corner), p5 (bottom-right), p6 (bottom-left)]
    """
    if len(eye_points) != 6:
        raise ValueError("compute_ear expects exactly 6 landmarks.")
    p1, p2, p3, p4, p5, p6 = eye_points
    vertical_a = euclidean_distance(p2, p6)
    vertical_b = euclidean_distance(p3, p5)
    horizontal = euclidean_distance(p1, p4)
    if horizontal <= 1e-6:
        return 0.0
    return (vertical_a + vertical_b) / (2.0 * horizontal)


def compute_mar(mouth_points: Sequence[Sequence[float]]) -> float:
    """Compute Mouth Aspect Ratio (MAR) from 8 ordered mouth landmarks.

    Order: [left_corner, top1, top2, top3, right_corner, bot3, bot2, bot1]
    """
    if len(mouth_points) != 8:
        raise ValueError("compute_mar expects exactly 8 landmarks.")
    horizontal = euclidean_distance(mouth_points[0], mouth_points[4])
    if horizontal <= 1e-6:
        return 0.0
    v1 = euclidean_distance(mouth_points[1], mouth_points[7])
    v2 = euclidean_distance(mouth_points[2], mouth_points[6])
    v3 = euclidean_distance(mouth_points[3], mouth_points[5])
    return (v1 + v2 + v3) / (3.0 * horizontal)


def compute_perclos(closed_samples: Sequence[bool]) -> float:
    """Percentage of eyelid closure over a rolling boolean sample window (0.0 to 1.0)."""
    if not closed_samples:
        return 0.0
    closed_count = sum(1 for flag in closed_samples if flag)
    return float(closed_count) / float(len(closed_samples))


def estimate_head_pose_angles(
    image_points_2d: Sequence[Sequence[float]],
    frame_width: int,
    frame_height: int,
) -> Tuple[float, float, float]:
    """Estimate (yaw, pitch, roll) in degrees via cv2.solvePnP.

    Conventions:
    - pitch > 0: head tilted downward (nodding / drooping)
    - yaw > 0 / < 0: turned left / right
    - roll: lateral ear-to-shoulder tilt
    """
    if len(image_points_2d) != 6:
        raise ValueError("estimate_head_pose_angles expects exactly 6 landmarks.")
    import cv2
    import numpy as np

    pts_2d = np.array(image_points_2d, dtype=np.float64)
    model_pts = np.array(MODEL_3D_FACE_POINTS, dtype=np.float64)
    focal_length = float(frame_width)
    center = (float(frame_width) / 2.0, float(frame_height) / 2.0)
    camera_matrix = np.array(
        [
            [focal_length, 0.0, center[0]],
            [0.0, focal_length, center[1]],
            [0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )
    dist_coeffs = np.zeros((4, 1), dtype=np.float64)

    success, rotation_vec, _translation_vec = cv2.solvePnP(
        model_pts,
        pts_2d,
        camera_matrix,
        dist_coeffs,
        flags=cv2.SOLVEPNP_ITERATIVE,
    )
    if not success:
        return (0.0, 0.0, 0.0)

    rotation_mat, _ = cv2.Rodrigues(rotation_vec)
    # Stable ZYX Euler extraction (avoids decomposeProjectionMatrix 180-deg flip spikes)
    sy = math.sqrt(
        float(rotation_mat[0, 0]) * float(rotation_mat[0, 0])
        + float(rotation_mat[1, 0]) * float(rotation_mat[1, 0])
    )
    singular = sy < 1e-6
    if not singular:
        pitch = math.degrees(math.atan2(float(rotation_mat[2, 1]), float(rotation_mat[2, 2])))
        yaw = math.degrees(math.atan2(-float(rotation_mat[2, 0]), sy))
        roll = math.degrees(math.atan2(float(rotation_mat[1, 0]), float(rotation_mat[0, 0])))
    else:
        pitch = math.degrees(math.atan2(-float(rotation_mat[1, 2]), float(rotation_mat[1, 1])))
        yaw = math.degrees(math.atan2(-float(rotation_mat[2, 0]), sy))
        roll = 0.0

    # Fold front-facing camera mirrored pitch (+/-180) cleanly to [-90, 90]
    def _fold(angle: float) -> float:
        while angle > 180.0:
            angle -= 360.0
        while angle < -180.0:
            angle += 360.0
        if angle > 90.0:
            angle = 180.0 - angle
        elif angle < -90.0:
            angle = -180.0 - angle
        return max(-90.0, min(90.0, angle))

    # Negate pitch so nodding/drooping DOWN is positive and looking UP is negative
    # (matches MODEL_3D_FACE_POINTS coordinate convention where chin has negative Y).
    pitch_out = _fold(-pitch)
    yaw_out = _fold(yaw)
    roll_out = _fold(roll)
    return (yaw_out, pitch_out, roll_out)


def compute_sway_metrics(
    pose_history: Sequence[Tuple[float, float, float]],
    nose_x_history: Optional[Sequence[float]] = None,
) -> Dict[str, float]:
    """Measure head sway variability and lateral drift over a pose window."""
    if len(pose_history) < 3:
        return {
            "yaw_std": 0.0,
            "pitch_std": 0.0,
            "roll_std": 0.0,
            "lateral_drift_std": 0.0,
            "sway_score": 0.0,
        }

    yaw_std = float(statistics.pstdev([float(p[0]) for p in pose_history]))
    pitch_std = float(statistics.pstdev([float(p[1]) for p in pose_history]))
    roll_std = float(statistics.pstdev([float(p[2]) for p in pose_history]))

    lateral_drift_std = 0.0
    if nose_x_history and len(nose_x_history) >= 3:
        lateral_drift_std = float(
            statistics.pstdev([float(x) for x in nose_x_history])
        )

    # Normalize into a heuristic 0..1 sway indicator (not a medical/BAC score)
    combined = (
        min(yaw_std / 18.0, 1.0) * 0.35
        + min(roll_std / 14.0, 1.0) * 0.35
        + min(pitch_std / 15.0, 1.0) * 0.15
        + min(lateral_drift_std / 0.08, 1.0) * 0.15
    )
    return {
        "yaw_std": round(yaw_std, 2),
        "pitch_std": round(pitch_std, 2),
        "roll_std": round(roll_std, 2),
        "lateral_drift_std": round(lateral_drift_std, 4),
        "sway_score": round(max(0.0, min(1.0, combined)), 3),
    }


def analyze_lighting_quality(frame_bgr: object) -> Dict[str, object]:
    """Classify frame illumination and contrast for lighting-aware monitoring."""
    import cv2
    import numpy as np

    if frame_bgr is None or getattr(frame_bgr, "size", 0) == 0:
        return {"mean_luminance": 0.0, "contrast_std": 0.0, "condition": "unknown"}

    gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
    mean_lum = float(np.mean(gray))
    std_lum = float(np.std(gray))

    if mean_lum < 45.0:
        condition = "very_dim"
    elif mean_lum < 85.0:
        condition = "dim"
    elif mean_lum > 205.0:
        condition = "overexposed"
    else:
        condition = "normal"

    return {
        "mean_luminance": round(mean_lum, 1),
        "contrast_std": round(std_lum, 1),
        "condition": condition,
    }
