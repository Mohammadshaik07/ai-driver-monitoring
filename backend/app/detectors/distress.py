"""Potential cardiac / medical distress detector.

Monitors visible posture loss, sustained forward head drooping, lateral collapse,
sudden downward drop velocity, and visual unresponsiveness (smoothed low motion
combined with closed eyes or abnormal posture).

IMPORTANT MEDICAL DISCLAIMER:
A camera CANNOT diagnose a heart attack or cardiac condition. All alerts
from this module indicate *possible medical distress* requiring immediate
human verification and professional medical assessment.
"""
from __future__ import annotations

import math
from dataclasses import asdict, dataclass
from typing import Any, Dict, Optional, Tuple

from app.detectors import CARDIAC_DISTRESS_DISCLAIMER


@dataclass
class DistressResult:
    available: bool = True
    sustained_head_droop: bool = False
    head_droop_duration_s: float = 0.0
    sudden_posture_drop: bool = False
    drop_velocity_norm_per_s: float = 0.0
    visual_unresponsiveness: bool = False
    unresponsive_duration_s: float = 0.0
    lateral_collapse: bool = False
    lateral_collapse_duration_s: float = 0.0
    distress_flag: bool = False
    disclaimer: str = CARDIAC_DISTRESS_DISCLAIMER
    notes: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class DistressDetector:
    """Tracks head droop, sudden vertical drop, lateral slump, and unresponsiveness."""

    def __init__(
        self,
        pitch_droop_deg: float = 20.0,
        roll_collapse_deg: float = 22.0,
        sudden_drop_velocity_threshold: float = 0.35,  # normalized frame height / sec
        motion_epsilon: float = 0.018,  # tolerates normal webcam sensor jitter
        droop_trigger_seconds: float = 2.5,
        collapse_trigger_seconds: float = 2.5,
        unresponsiveness_seconds: float = 5.0,
    ) -> None:
        self.pitch_droop_deg = pitch_droop_deg
        self.roll_collapse_deg = roll_collapse_deg
        self.sudden_drop_velocity_threshold = sudden_drop_velocity_threshold
        self.motion_epsilon = motion_epsilon
        self.droop_trigger_seconds = droop_trigger_seconds
        self.collapse_trigger_seconds = collapse_trigger_seconds
        self.unresponsiveness_seconds = unresponsiveness_seconds

        self._smooth_nose: Optional[Tuple[float, float]] = None
        self._prev_nose: Optional[Tuple[float, float]] = None
        self._prev_ts: Optional[float] = None
        self._droop_since: Optional[float] = None
        self._collapse_since: Optional[float] = None
        self._still_since: Optional[float] = None

    def reset(self) -> None:
        self._smooth_nose = None
        self._prev_nose = None
        self._prev_ts = None
        self._droop_since = None
        self._collapse_since = None
        self._still_since = None

    def detect(
        self,
        face_detected: bool,
        nose_tip_norm: Optional[Tuple[float, float]],
        pitch: Optional[float],
        roll: Optional[float],
        eyes_closed: bool,
        timestamp: float,
    ) -> DistressResult:
        """Analyze temporal facial posture cues for potential medical distress."""
        if not face_detected or nose_tip_norm is None:
            # Losing face completely is NOT a heart attack indicator by itself;
            # driver could be looking away or camera blocked.
            self._prev_nose = None
            self._prev_ts = timestamp
            return DistressResult(
                available=True,
                distress_flag=False,
                notes="Face not visible; cannot evaluate posture distress reliably.",
            )

        # Smooth nose tip with EMA (reduces false stillness resets from sensor noise)
        if self._smooth_nose is None:
            smooth = (float(nose_tip_norm[0]), float(nose_tip_norm[1]))
        else:
            alpha = 0.45
            smooth = (
                alpha * float(nose_tip_norm[0]) + (1.0 - alpha) * self._smooth_nose[0],
                alpha * float(nose_tip_norm[1]) + (1.0 - alpha) * self._smooth_nose[1],
            )
        self._smooth_nose = smooth

        drop_velocity = 0.0
        motion_mag = 0.0
        if self._prev_nose is not None and self._prev_ts is not None:
            dt = timestamp - self._prev_ts
            if dt > 1e-3:
                dx = smooth[0] - self._prev_nose[0]
                dy = smooth[1] - self._prev_nose[1]  # positive = downward
                motion_mag = math.sqrt(dx * dx + dy * dy)
                drop_velocity = max(0.0, dy / dt)

        self._prev_nose = smooth
        self._prev_ts = timestamp

        # 1. Sudden downward posture drop
        sudden_drop = drop_velocity >= self.sudden_drop_velocity_threshold

        # 2. Sustained forward head droop (positive pitch = nodding/tilting DOWN)
        droop_dur = 0.0
        is_drooping = pitch is not None and pitch >= self.pitch_droop_deg
        if is_drooping:
            if self._droop_since is None:
                self._droop_since = timestamp
            droop_dur = max(0.0, timestamp - self._droop_since)
        else:
            self._droop_since = None
        sustained_droop = droop_dur >= self.droop_trigger_seconds

        # 3. Lateral head collapse (sustained ear-to-shoulder tilt)
        collapse_dur = 0.0
        is_collapsed = roll is not None and abs(roll) >= self.roll_collapse_deg
        if is_collapsed:
            if self._collapse_since is None:
                self._collapse_since = timestamp
            collapse_dur = max(0.0, timestamp - self._collapse_since)
        else:
            self._collapse_since = None
        lateral_collapse = collapse_dur >= self.collapse_trigger_seconds

        # 4. Visual unresponsiveness (low motion + closed eyes OR abnormal posture)
        is_still_and_abnormal = motion_mag < self.motion_epsilon and (
            eyes_closed or is_drooping or is_collapsed
        )
        still_dur = 0.0
        if is_still_and_abnormal:
            if self._still_since is None:
                self._still_since = timestamp
            still_dur = max(0.0, timestamp - self._still_since)
        else:
            self._still_since = None
        unresponsive = still_dur >= self.unresponsiveness_seconds

        # Flag distress if unresponsive, OR sustained droop/collapse (even with eyes partially occluded)
        distress_flag = unresponsive or sustained_droop or lateral_collapse

        return DistressResult(
            available=True,
            sustained_head_droop=sustained_droop,
            head_droop_duration_s=round(droop_dur, 2),
            sudden_posture_drop=sudden_drop,
            drop_velocity_norm_per_s=round(drop_velocity, 3),
            visual_unresponsiveness=unresponsive,
            unresponsive_duration_s=round(still_dur, 2),
            lateral_collapse=lateral_collapse,
            lateral_collapse_duration_s=round(collapse_dur, 2),
            distress_flag=distress_flag,
            disclaimer=CARDIAC_DISTRESS_DISCLAIMER,
        )
