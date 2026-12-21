"""Evaluate and compare multiple YOLOv8 / YOLO11 checkpoints on a held-out test split.

Outputs a JSON benchmark report containing real measured Precision, Recall, F1,
mAP@0.5, mAP@0.5:0.95, latency (ms), FPS, and model file size (MB).
"""
from __future__ import annotations

import argparse
import json
import os
import time
from typing import Dict, List


def evaluate_checkpoint(weights_path: str, data_yaml: str, imgsz: int) -> Dict[str, object]:
    import numpy as np
    from ultralytics import YOLO  # type: ignore

    model = YOLO(weights_path)
    metrics = model.val(data=data_yaml, imgsz=imgsz, split="test", verbose=False)

    precision = float(metrics.box.mp)
    recall = float(metrics.box.mr)
    f1 = (2.0 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0
    map50 = float(metrics.box.map50)
    map50_95 = float(metrics.box.map)

    # Measure inference speed on synthetic frame tensor (50 warm-timed iterations)
    dummy = np.zeros((imgsz, imgsz, 3), dtype=np.uint8)
    for _ in range(5):
        model.predict(dummy, verbose=False)
    t0 = time.perf_counter()
    iters = 50
    for _ in range(iters):
        model.predict(dummy, verbose=False)
    avg_ms = ((time.perf_counter() - t0) * 1000.0) / float(iters)
    fps = 1000.0 / avg_ms if avg_ms > 0 else 0.0
    size_mb = os.path.getsize(weights_path) / (1024.0 * 1024.0)

    return {
        "model_name": os.path.basename(weights_path),
        "task": "alcohol_container_detection",
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1_score": round(f1, 4),
        "map50": round(map50, 4),
        "map50_95": round(map50_95, 4),
        "inference_ms": round(avg_ms, 2),
        "fps": round(fps, 1),
        "size_mb": round(size_mb, 2),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--weights", nargs="+", required=True, help="List of .pt checkpoints to compare")
    parser.add_argument("--data", default="ml/training/dataset_configs/alcohol_containers.yaml")
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--out", default="ml/evaluation/yolo_benchmark_results.json")
    args = parser.parse_args()

    results: List[Dict[str, object]] = []
    for w in args.weights:
        if not os.path.isfile(w):
            print("Skipping missing weight file: {0}".format(w))
            continue
        row = evaluate_checkpoint(w, args.data, args.imgsz)
        results.append(row)
        print(row)

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(results, fh, indent=2)
    print("Saved real benchmark report to {0}".format(args.out))


if __name__ == "__main__":
    main()
