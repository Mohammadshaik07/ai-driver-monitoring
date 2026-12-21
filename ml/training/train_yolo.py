"""Train and compare YOLOv8 / YOLO11 models on the alcohol container dataset.

Usage (requires Python 3.10+ and `ultralytics`):
    python ml/training/train_yolo.py --model yolo11n.pt --data ml/training/dataset_configs/alcohol_containers.yaml --epochs 50
"""
from __future__ import annotations

import argparse
import os


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train YOLOv8/YOLO11 alcohol container detector.")
    parser.add_argument("--model", default="yolo11n.pt", help="Base checkpoint (yolov8n.pt, yolov8s.pt, yolo11n.pt, yolo11s.pt)")
    parser.add_argument("--data", default="ml/training/dataset_configs/alcohol_containers.yaml", help="Dataset YAML path")
    parser.add_argument("--epochs", type=int, default=50)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--device", default="0", help="CUDA device id or 'cpu'")
    parser.add_argument("--project", default="ml/runs/alcohol_yolo")
    parser.add_argument("--name", default="yolo11n_exp1")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if not os.path.isfile(args.data):
        raise FileNotFoundError(
            "Dataset YAML not found: {0}. Prepare dataset per ml/datasets/README.md".format(args.data)
        )

    from ultralytics import YOLO  # type: ignore

    model = YOLO(args.model)
    model.train(
        data=args.data,
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=args.device,
        project=args.project,
        name=args.name,
        patience=15,
        cos_lr=True,
        hsv_v=0.4,  # Illumination robustness augmentation
        degrees=10.0,
        fliplr=0.5,
    )
    print("Training complete. Copy best.pt to ml/weights/alcohol_{0}".format(os.path.basename(args.model)))


if __name__ == "__main__":
    main()
