"""Evaluate detector lighting quality robustness across simulated brightness levels.

Applies deterministic brightness multipliers (very dim, dim, normal, bright/glare)
to a sample image or video frame directory and logs mean luminance & contrast.
"""
from __future__ import annotations

import argparse
import json
import os
import sys

import cv2
import numpy as np

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../backend")))
from app.detectors.geometry import analyze_lighting_quality  # noqa: E402


def apply_brightness(frame_bgr: np.ndarray, alpha: float, beta: float) -> np.ndarray:
    return cv2.convertScaleAbs(frame_bgr, alpha=alpha, beta=beta)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--image", required=True, help="Input test image path")
    parser.add_argument("--out", default="ml/evaluation/lighting_report.json")
    args = parser.parse_args()

    img = cv2.imread(args.image)
    if img is None:
        raise FileNotFoundError("Could not read image: {0}".format(args.image))

    scenarios = [
        ("very_dim", 0.30, -10.0),
        ("dim", 0.60, 0.0),
        ("normal", 1.00, 0.0),
        ("glare", 1.35, 65.0),
    ]
    report = []
    for name, alpha, beta in scenarios:
        mod = apply_brightness(img, alpha, beta)
        stats = analyze_lighting_quality(mod)
        report.append({"scenario": name, "alpha": alpha, "beta": beta, **stats})

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
