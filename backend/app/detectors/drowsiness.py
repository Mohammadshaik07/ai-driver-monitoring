"""Drowsiness & sleep deprivation detector using MediaPipe Face Mesh.

Computes exact EAR, MAR, blink rate, PERCLOS, and solvePnP head pose angles.
If MediaPipe is not installed in the host Python environment, the detector
reports `available=False` and `backend="unavailable"` instead of fabricating
fake facial metrics.
"""
from __future__ import annotations

from collections import deque
from dataclasses import asdict, dataclass, field
from typing import Any, Deque, Dict, List, Optional, Sequence, Tuple

from app.detectors.geometry import (
    HEAD_POSE_INDICES,
    LEFT_EYE_INDICES,
    MOUTH_INDICES,
    RIGHT_EYE_INDICES,
    compute_ear,
    compute_mar,
    compute_perclos,
    estimate_head_pose_angles,
)

try:
    import mediapipe as mp  # type: ignore

    _HAS_MEDIAPIPE = True
except Exception:
    mp = None
    _HAS_MEDIAPIPE = False


@dataclass
class DrowsinessResult:
    backend: str = "unavailable"
    available: bool = False
    face_detected: bool = False
    ear: Optional[float] = None
    left_ear: Optional[float] = None
    right_ear: Optional[float] = None
    mar: Optional[float] = None
    yaw: Optional[float] = None
    pitch: Optional[float] = None
    roll: Optional[float] = None
    eyes_closed: bool = False
    yawning: bool = False
    eye_closure_duration_s: float = 0.0
    yawn_duration_s: float = 0.0
    head_nod_duration_s: float = 0.0
    perclos_60s: float = 0.0
    blinks_per_minute: float = 0.0
    face_bbox: Optional[List[float]] = None  # normalized [x1, y1, x2, y2]
    nose_tip_norm: Optional[Tuple[float, float]] = None
    eye_landmarks_norm: List[List[float]] = field(default_factory=list)
    notes: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class DrowsinessDetector:
    """Tracks eye closure, yawning, blink frequency, PERCLOS, and head pose."""

    def __init__(
        self,
        ear_threshold: float = 0.22,
        mar_threshold: float = 0.65,
        head_pitch_drop_deg: float = 22.0,
        min_blink_duration_s: float = 0.06,
        max_blink_duration_s: float = 0.55,
        use_mediapipe: bool = True,
    ) -> None:
        self.ear_threshold = ear_threshold
        self.mar_threshold = mar_threshold
        self.head_pitch_drop_deg = head_pitch_drop_deg
        self.min_blink_duration_s = min_blink_duration_s
        self.max_blink_duration_s = max_blink_duration_s

        self._face_mesh = None
        self.available = False
        self.backend = "unavailable"
        self.init_message = ""

        if use_mediapipe and _HAS_MEDIAPIPE:
            try:
                self._face_mesh = mp.solutions.face_mesh.FaceMesh(
                    static_image_mode=False,
                    max_num_faces=1,
                    refine_landmarks=True,
                    min_detection_confidence=0.5,
                    min_tracking_confidence=0.5,
                )
                self.available = True
                self.backend = "mediapipe_face_mesh"
                self.init_message = "MediaPipe Face Mesh (468+ iris landmarks) active."
            except Exception as exc:
                self.init_message = "MediaPipe initialization failed: {0}".format(exc)
        else:
            self.init_message = (
                "MediaPipe not installed in this Python runtime. Install requirements.txt "
                "on Python 3.10/3.11 for live EAR/MAR/head-pose inference."
            )

        # Temporal tracking buffers (reset per session via reset())
        self._eye_closed_since: Optional[float] = None
        self._yawn_since: Optional[float] = None
        self._head_nod_since: Optional[float] = None
        self._blink_timestamps: Deque[float] = deque()
        self._perclos_samples: Deque[Tuple[float, bool]] = deque()
        self.total_blinks: int = 0

        # Accuracy improvements: EMA smoothing, hysteresis & pose spike guard
        self._ema_ear: Optional[float] = None
        self._ema_mar: Optional[float] = None
        self._ema_pose: Optional[Tuple[float, float, float]] = None
        self._eye_open_grace: int = 0
        self._closed_consec: int = 0
        self._yawn_consec: int = 0
        self._baseline_samples: Deque[float] = deque(maxlen=40)

    def reset(self) -> None:
        self._eye_closed_since = None
        self._yawn_since = None
        self._head_nod_since = None
        self._blink_timestamps.clear()
        self._perclos_samples.clear()
        self.total_blinks = 0
        self._ema_ear = None
        self._ema_mar = None
        self._ema_pose = None
        self._eye_open_grace = 0
        self._closed_consec = 0
        self._yawn_consec = 0
        self._baseline_samples.clear()

    def analyze_landmarks(
        self,
        landmarks_px: Sequence[Tuple[float, float]],
        frame_width: int,
        frame_height: int,
        timestamp: float,
    ) -> DrowsinessResult:
        """Analyze extracted 2D pixel landmarks (also directly unit-testable)."""
        left_eye = [landmarks_px[i] for i in LEFT_EYE_INDICES]
        right_eye = [landmarks_px[i] for i in RIGHT_EYE_INDICES]
        mouth = [landmarks_px[i] for i in MOUTH_INDICES]
        pose_pts = [landmarks_px[i] for i in HEAD_POSE_INDICES]

        left_ear = compute_ear(left_eye)
        right_ear = compute_ear(right_eye)
        raw_ear = (left_ear + right_ear) / 2.0
        raw_mar = compute_mar(mouth)
        raw_yaw, raw_pitch, raw_roll = estimate_head_pose_angles(
            pose_pts, frame_width, frame_height
        )

        # EMA smoothing removes single-frame webcam noise spikes
        a_ear = 0.45
        self._ema_ear = raw_ear if self._ema_ear is None else (a_ear * raw_ear + (1.0 - a_ear) * self._ema_ear)
        self._ema_mar = raw_mar if self._ema_mar is None else (a_ear * raw_mar + (1.0 - a_ear) * self._ema_mar)
        ear = self._ema_ear
        mar = self._ema_mar

        # Reject implausible single-frame pose spikes (> 45 deg jump)
        if self._ema_pose is None:
            self._ema_pose = (raw_yaw, raw_pitch, raw_roll)
        else:
            py, pp, pr = self._ema_pose
            dy = max(-45.0, min(45.0, raw_yaw - py))
            dp = max(-45.0, min(45.0, raw_pitch - pp))
            dr = max(-45.0, min(45.0, raw_roll - pr))
            a_pose = 0.38
            self._ema_pose = (
                py + a_pose * dy,
                pp + a_pose * dp,
                pr + a_pose * dr,
            )
        yaw, pitch, roll = self._ema_pose

        # Auto-calibrate baseline EAR gently using confident open-eye frames
        if ear > 0.24 and len(self._baseline_samples) < 40:
            self._baseline_samples.append(ear)

        # Temporal eye closure with 1-frame hysteresis grace (reduces flicker)
        frame_eyes_closed = ear < self.ear_threshold
        if frame_eyes_closed:
            self._closed_consec += 1
            self._eye_open_grace = 0
        else:
            self._closed_consec = 0
            self._eye_open_grace += 1

        eyes_closed = frame_eyes_closed or (
            self._eye_closed_since is not None and self._eye_open_grace <= 1
        )
        eye_closure_duration = 0.0
        if eyes_closed:
            if self._eye_closed_since is None:
                self._eye_closed_since = timestamp
            eye_closure_duration = max(0.0, timestamp - self._eye_closed_since)
        else:
            if self._eye_closed_since is not None:
                closed_dur = timestamp - self._eye_closed_since
                if self.min_blink_duration_s <= closed_dur <= self.max_blink_duration_s:
                    self._blink_timestamps.append(timestamp)
                    self.total_blinks += 1
            self._eye_closed_since = None

        # Maintain 60 s sliding windows
        cutoff_60s = timestamp - 60.0
        self._perclos_samples.append((timestamp, frame_eyes_closed))
        while self._perclos_samples and self._perclos_samples[0][0] < cutoff_60s:
            self._perclos_samples.popleft()
        while self._blink_timestamps and self._blink_timestamps[0] < cutoff_60s:
            self._blink_timestamps.popleft()

        perclos = compute_perclos([flag for _ts, flag in self._perclos_samples])
        if self._perclos_samples:
            window_span = max(
                10.0, timestamp - self._perclos_samples[0][0]
            )
            blinks_per_min = (len(self._blink_timestamps) / window_span) * 60.0
        else:
            blinks_per_min = 0.0

        # Temporal yawning (require 2 consecutive frames to suppress talking spikes)
        frame_yawning = mar > self.mar_threshold
        self._yawn_consec = (self._yawn_consec + 1) if frame_yawning else 0
        yawning = self._yawn_consec >= 2
        yawn_duration = 0.0
        if yawning:
            if self._yawn_since is None:
                self._yawn_since = timestamp
            yawn_duration = max(0.0, timestamp - self._yawn_since)
        else:
            self._yawn_since = None

        # Head nod / forward pitch droop
        head_nodding = pitch >= self.head_pitch_drop_deg
        head_nod_duration = 0.0
        if head_nodding:
            if self._head_nod_since is None:
                self._head_nod_since = timestamp
            head_nod_duration = max(0.0, timestamp - self._head_nod_since)
        else:
            self._head_nod_since = None

        xs = [pt[0] for pt in landmarks_px]
        ys = [pt[1] for pt in landmarks_px]
        bbox = [
            round(max(0.0, min(xs) / float(frame_width)), 4),
            round(max(0.0, min(ys) / float(frame_height)), 4),
            round(min(1.0, max(xs) / float(frame_width)), 4),
            round(min(1.0, max(ys) / float(frame_height)), 4),
        ]
        nose = landmarks_px[1]
        nose_norm = (
            round(float(nose[0]) / float(frame_width), 4),
            round(float(nose[1]) / float(frame_height), 4),
        )
        eye_norm = [
            [round(pt[0] / float(frame_width), 4), round(pt[1] / float(frame_height), 4)]
            for pt in (left_eye + right_eye)
        ]

        return DrowsinessResult(
            backend=self.backend if self.available else "landmarks_direct",
            available=True,
            face_detected=True,
            ear=round(ear, 3),
            left_ear=round(left_ear, 3),
            right_ear=round(right_ear, 3),
            mar=round(mar, 3),
            yaw=round(yaw, 2),
            pitch=round(pitch, 2),
            roll=round(roll, 2),
            eyes_closed=eyes_closed,
            yawning=yawning,
            eye_closure_duration_s=round(eye_closure_duration, 2),
            yawn_duration_s=round(yawn_duration, 2),
            head_nod_duration_s=round(head_nod_duration, 2),
            perclos_60s=round(perclos, 3),
            blinks_per_minute=round(blinks_per_min, 1),
            face_bbox=bbox,
            nose_tip_norm=nose_norm,
            eye_landmarks_norm=eye_norm,
        )

    def detect(self, frame_bgr: Any, timestamp: float) -> DrowsinessResult:
        """Run MediaPipe Face Mesh on a BGR OpenCV frame."""
        if not self.available or self._face_mesh is None:
            return DrowsinessResult(
                backend="unavailable",
                available=False,
                face_detected=False,
                notes=self.init_message,
            )

        import cv2

        height, width = frame_bgr.shape[:2]
        rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
        output = self._face_mesh.process(rgb)

        if not output.multi_face_landmarks:
            return DrowsinessResult(
                backend=self.backend,
                available=True,
                face_detected=False,
                notes="No face detected in frame.",
            )

        lm_list = output.multi_face_landmarks[0].landmark
        landmarks_px = [(lm.x * width, lm.y * height) for lm in lm_list]
        return self.analyze_landmarks(landmarks_px, width, height, timestamp)

    def close(self) -> None:
        if self._face_mesh is not None:
            try:
                self._face_mesh.close()
            except Exception:
                pass
            self._face_mesh = None
