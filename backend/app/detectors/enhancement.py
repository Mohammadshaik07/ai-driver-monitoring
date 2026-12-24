"""Adaptive low-light / night-time frame enhancement for CV accuracy.

Automatically activates ONLY when a frame is classified as `dim` or `very_dim`.
Uses LAB-space CLAHE + adaptive gamma correction (+ gentle denoising in extreme
darkness) to sharpen eyelids, mouth contours, and cabin containers without
washing out daylight frames or adding unnecessary latency in normal lighting.
"""
from __future__ import annotations

from typing import Any, Dict, Tuple


def compute_adaptive_gamma(mean_luminance: float) -> float:
    """Return gamma < 1.0 to brighten dark frames smoothly (target ~115 luma)."""
    lum = max(8.0, min(115.0, float(mean_luminance)))
    if lum >= 95.0:
        return 1.0
    # Smooth power curve: lum=25 -> gamma~0.48, lum=60 -> gamma~0.72, lum=90 -> gamma~0.94
    gamma = lum / 115.0
    return round(max(0.42, min(0.95, 0.25 + 0.72 * gamma)), 2)


_GAMMA_LUT_CACHE: Dict[float, Any] = {}
_CLAHE_CACHE: Dict[float, Any] = {}


def _get_gamma_lut(gamma: float) -> Any:
    import numpy as np

    key = round(float(gamma), 2)
    lut = _GAMMA_LUT_CACHE.get(key)
    if lut is None:
        lut = np.array(
            [min(255, int(round(((i / 255.0) ** key) * 255.0))) for i in range(256)],
            dtype=np.uint8,
        )
        _GAMMA_LUT_CACHE[key] = lut
    return lut


def _get_clahe(clip: float) -> Any:
    import cv2

    clahe = _CLAHE_CACHE.get(clip)
    if clahe is None:
        clahe = cv2.createCLAHE(clipLimit=clip, tileGridSize=(8, 8))
        _CLAHE_CACHE[clip] = clahe
    return clahe


def enhance_low_light_frame(
    frame_bgr: Any,
    lighting: Dict[str, Any],
) -> Tuple[Any, Dict[str, Any]]:
    """Enhance dim/very_dim frames and return (frame, updated_lighting_meta)."""
    meta = dict(lighting or {})
    condition = str(meta.get("condition", "unknown"))
    mean_lum = float(meta.get("mean_luminance", 128.0) or 128.0)

    if condition not in ("dim", "very_dim"):
        meta["enhancement_applied"] = "none"
        meta["gamma_used"] = 1.0
        meta["enhanced_luminance"] = meta.get("mean_luminance", 0.0)
        return frame_bgr, meta

    import cv2
    import numpy as np

    gamma = compute_adaptive_gamma(mean_lum)

    # 1. Adaptive gamma lift via cached 256-entry lookup table
    boosted = cv2.LUT(frame_bgr, _get_gamma_lut(gamma))

    # 2. Cached CLAHE on LAB L-channel (sharpens eye corners & dark containers without color shift)
    lab = cv2.cvtColor(boosted, cv2.COLOR_BGR2LAB)
    l_chan, a_chan, b_chan = cv2.split(lab)
    clip = 3.0 if condition == "very_dim" else 2.2
    l_enhanced = _get_clahe(clip).apply(l_chan)
    merged = cv2.merge((l_enhanced, a_chan, b_chan))
    enhanced = cv2.cvtColor(merged, cv2.COLOR_LAB2BGR)

    mode = "clahe_gamma"
    # 3. Gentle denoising only in very dark cabins (preserves crisp eyelid edges for EAR)
    if condition == "very_dim":
        enhanced = cv2.GaussianBlur(enhanced, (3, 3), 0.45)
        mode = "clahe_gamma_denoise"

    gray_after = cv2.cvtColor(enhanced, cv2.COLOR_BGR2GRAY)
    meta["enhancement_applied"] = mode
    meta["gamma_used"] = gamma
    meta["enhanced_luminance"] = round(float(np.mean(gray_after)), 1)
    return enhanced, meta
