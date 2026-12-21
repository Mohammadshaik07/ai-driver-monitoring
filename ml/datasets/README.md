# Public & Legally Usable Datasets Guide

Keep raw datasets outside Git (already ignored in `.gitignore`).

## 1. Drowsiness & Eye-State Datasets
| Dataset | Content | Split Policy | Notes |
|---|---|---|---|
| **MRL Eye Dataset** | ~84,898 RGB/IR eye crops (open/closed, glasses, lighting) | Split by subject ID | Ideal for `ml/training/train_eye_cnn.py` |
| **UTA-RLDD** | 60 subjects, alert / low-vigilant / drowsy videos | **Subject-wise** fold | Prevents near-duplicate frame leakage |
| **YawDD** | Dashboard & mirror camera yawning + talking videos | Subject-wise | Talking provides critical hard negatives for MAR |
| **NTHU-DDD** | Day/night IR, sunglasses, head nodding | Official subject split | Stress-tests low-light & occlusion |

## 2. Alcohol Container Detection Datasets
| Dataset | Classes | Format |
|---|---|---|
| **COCO 2017** (subset) | `bottle`, `wine glass`, `cup` | Convert to YOLO TXT (`ml/training/dataset_configs/alcohol_containers.yaml`) |
| **Open Images V7** (subset) | `Bottle`, `Beer`, `Wine`, `Wine glass`, `Tin can` | Export via `fiftyone` or OIDv4 ToolKit |
| **Roboflow Universe** (CC BY 4.0) | Cabin-angle bottles/cans | Verify license before academic redistribution |

## 3. Abnormal Posture / Distress Validation
- **NTU RGB+D** (academic access) for slump / collapse motion sequences.
- Consented lab-recorded seated head-drop & stillness clips strictly for **threshold validation** (never claim real cardiac diagnosis validation without clinical datasets and IRB approval).

## Expected Directory Layout After Download
```text
ml/datasets/
├── alcohol_containers/
│   ├── images/train/  images/val/  images/test/
│   └── labels/train/  labels/val/  labels/test/
└── mrl_eye/
    ├── train/open/    train/closed/
    ├── val/open/      val/closed/
    └── test/open/     test/closed/
```
