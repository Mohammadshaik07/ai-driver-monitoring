from __future__ import annotations

import os
import sys

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../backend")))

from app.detectors.geometry import (  # noqa: E402
    analyze_lighting_quality,
    compute_ear,
    compute_mar,
    compute_perclos,
    compute_sway_metrics,
    estimate_head_pose_angles,
)


def _try_import_numpy():
    try:
        import numpy as np

        return np
    except Exception as exc:
        pytest.skip("NumPy native DLL unavailable in this environment: {0}".format(exc))
        return None


def test_compute_ear_open_vs_closed():
    open_eye = [(0, 0), (10, 6), (20, 6), (30, 0), (20, -6), (10, -6)]
    closed_eye = [(0, 0), (10, 1), (20, 1), (30, 0), (20, -1), (10, -1)]
    ear_open = compute_ear(open_eye)
    ear_closed = compute_ear(closed_eye)
    assert ear_open > 0.35
    assert ear_closed < 0.10
    assert ear_open > ear_closed


def test_compute_ear_invalid_length_raises():
    with pytest.raises(ValueError):
        compute_ear([(0, 0), (1, 1)])


def test_compute_mar_yawn_vs_closed():
    closed_mouth = [
        (0, 0), (10, 1), (20, 1), (30, 1),
        (40, 0), (30, -1), (20, -1), (10, -1),
    ]
    open_yawn = [
        (0, 0), (10, 14), (20, 16), (30, 14),
        (40, 0), (30, -14), (20, -16), (10, -14),
    ]
    assert compute_mar(closed_mouth) < 0.15
    assert compute_mar(open_yawn) > 0.65


def test_compute_perclos():
    assert compute_perclos([]) == 0.0
    assert compute_perclos([True, False, True, False]) == pytest.approx(0.5)
    assert compute_perclos([True, True, True]) == pytest.approx(1.0)


def test_compute_sway_metrics_stable_vs_erratic():
    stable = [(0.0, 2.0, 0.5)] * 10
    erratic = [(-22.0, 5.0, -16.0), (20.0, -4.0, 15.0)] * 5
    res_stable = compute_sway_metrics(stable, [0.5] * 10)
    res_erratic = compute_sway_metrics(erratic, [0.35, 0.65] * 5)
    assert res_stable["sway_score"] == 0.0
    assert res_erratic["sway_score"] > 0.7


def test_estimate_head_pose_returns_finite_angles():
    np = _try_import_numpy()
    pts = [
        (320.0, 240.0),  # nose tip
        (320.0, 360.0),  # chin
        (240.0, 190.0),  # left eye
        (400.0, 190.0),  # right eye
        (270.0, 300.0),  # left mouth
        (370.0, 300.0),  # right mouth
    ]
    down_pts = [
        (320.0, 285.0),
        (320.0, 380.0),
        (240.0, 205.0),
        (400.0, 205.0),
        (270.0, 335.0),
        (370.0, 335.0),
    ]
    yaw, pitch, roll = estimate_head_pose_angles(pts, 640, 480)
    _yd, pitch_down, _rd = estimate_head_pose_angles(down_pts, 640, 480)
    assert all(np.isfinite([yaw, pitch, roll, pitch_down]))
    assert -90.0 <= yaw <= 90.0
    assert -90.0 <= pitch <= 90.0
    assert -90.0 <= roll <= 90.0
    # Looking/nodding DOWN must produce higher (positive-direction) pitch than upright
    assert pitch_down > pitch


def test_analyze_lighting_quality_classes():
    np = _try_import_numpy()
    dark = np.full((100, 100, 3), 20, dtype=np.uint8)
    dim = np.full((100, 100, 3), 65, dtype=np.uint8)
    normal = np.full((100, 100, 3), 135, dtype=np.uint8)
    bright = np.full((100, 100, 3), 230, dtype=np.uint8)
    assert analyze_lighting_quality(dark)["condition"] == "very_dim"
    assert analyze_lighting_quality(dim)["condition"] == "dim"
    assert analyze_lighting_quality(normal)["condition"] == "normal"
    assert analyze_lighting_quality(bright)["condition"] == "overexposed"
