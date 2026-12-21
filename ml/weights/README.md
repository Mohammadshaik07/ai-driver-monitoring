# Model Weights Directory

Place trained or downloaded model weights here (ignored by Git due to file size):

- `yolo11n.pt` — Standard Ultralytics YOLO11n COCO baseline (fallback container classes: `bottle`, `wine glass`, `cup`)
- `alcohol_yolo11n.pt` — Fine-tuned YOLO11n on custom alcohol container dataset (`ml/training/train_yolo.py`)
- `alcohol_yolov8n.pt` — Fine-tuned YOLOv8n for version comparison (`ml/evaluation/evaluate_yolo.py`)
- `eye_state_cnn.pt` — Trained PyTorch lightweight eye open/closed CNN (`ml/training/train_eye_cnn.py`)

When weights are absent, the FastAPI backend honestly reports `yolo_available: false` rather than producing fake detections.
