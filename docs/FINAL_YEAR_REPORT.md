# Final-Year Engineering Project Report

## Vision-Based Driver Monitoring and Alert System Using YOLO Deep Learning Models for Detecting Sleep Deprivation, Alcohol Intake, and Heart Attack Risks

---

## Abstract

Driver fatigue, alcohol-related impairment, and sudden in-cabin medical emergencies contribute significantly to road traffic fatalities worldwide. Traditional single-task monitoring prototypes either rely solely on simple eye-blink heuristics or force every behavioural indicator into a single object detector. This project presents a modular, real-time, **Vision-Based Driver Monitoring and Alert System (DMS)** combining **MediaPipe Face Mesh** (468 3D facial landmarks for EAR, MAR, PERCLOS, and `solvePnP` head pose estimation), **YOLOv8/YOLO11** real-time object detection for visible alcohol-container cues, and **temporal posture/unresponsiveness analysis** for potential cardiac or medical distress indicators. A deterministic **Temporal Risk Engine** fuses multi-model signals across sliding windows with persistence durations, hysteresis, and alert cooldowns to suppress false positives and produce explainable 0–100 risk scores. The platform is delivered as a full-stack web application using **React.js, FastAPI, WebSockets, SQLAlchemy (PostgreSQL/MySQL/SQLite), and Chart.js**, built with privacy-by-design (no raw video persisted by default) and explicit clinical/legal disclaimers.

---

## Chapter 1: Introduction

### 1.1 Background & Problem Statement
Human error—particularly drowsiness, impaired driving, and sudden driver incapacitation—remains a dominant cause of severe collisions. Low-cost vehicles often lack factory-installed infrared driver-monitoring hardware, creating demand for camera-based software systems capable of operating on standard RGB/IR dashboard cameras.

### 1.2 Objectives
1. Detect **drowsiness and sleep deprivation** continuously via EAR, MAR, blink rate, PERCLOS, and head pose.
2. Assess **suspected alcohol-related impairment risk** using YOLO container detection fused with behavioural sway indicators (explicitly avoiding claims of confirmed intoxication).
3. Identify **potential medical/cardiac distress** patterns via sustained head droop, sudden vertical posture drop, and visual unresponsiveness (explicitly stating a camera cannot diagnose myocardial infarction).
4. Reduce false positives via sliding-window temporal fusion, hysteresis, and explainable multi-factor scoring.
5. Deliver a production-oriented web application with JWT authentication, RBAC (`driver` / `admin`), real-time WebSocket HUD, Chart.js analytics, and emergency contact notification adapters.

### 1.3 Scope & Limitations
- Vision-only monitoring **cannot measure BAC**, heart rate, ECG, or blood pressure.
- Severe occlusion (dark sunglasses, masks, steep camera angles) or extreme darkness degrades RGB landmark accuracy; IR cameras are recommended for night driving.
- Emergency SMS/email alerts depend on configured Twilio/SMTP credentials and network connectivity.

---

## Chapter 2: Literature Review (Summary)

| Area | Prior Approach | Key Insight Adopted |
|---|---|---|
| Eye-closure detection | Soukupová & Čech (2016) EAR | Scale-invariant vertical-to-horizontal landmark ratio remains robust across camera distance. |
| Fatigue metric | Dinges & Grace (1998) PERCLOS | Proportion of eye closure over a rolling 60 s window strongly correlates with micro-sleeps. |
| Real-time object detection | YOLOv8 / YOLO11 (Ultralytics) | Anchor-free decoupled heads improve small-object cabin container detection speed vs. two-stage R-CNNs. |
| Multi-task DMS | Single CNN vs. Hybrid pipelines | Dedicated models per modality outperform overloaded single detectors while improving explainability. |

---

## Chapter 3: Methodology & Multi-Model Architecture

Refer to [ARCHITECTURE.md](ARCHITECTURE.md) and [UML_DIAGRAMS.md](UML_DIAGRAMS.md) for system diagrams.

### 3.1 Eye Aspect Ratio (EAR)
Given 6 ordered eye landmarks $(p_1, p_2, p_3, p_4, p_5, p_6)$:
$$\mathrm{EAR} = \frac{\|p_2 - p_6\| + \|p_3 - p_5\|}{2 \|p_1 - p_4\|}$$
Blinks occur when $\mathrm{EAR} < \tau_{\mathrm{EAR}}$ (default `0.22`) for a brief duration (80–450 ms); prolonged closure ($\ge 1.5$ s) triggers high-severity drowsiness.

### 3.2 Mouth Aspect Ratio (MAR)
Given 8 mouth landmarks (horizontal corners $m_0, m_4$ and three vertical inner-lip pairs):
$$\mathrm{MAR} = \frac{\|m_1 - m_7\| + \|m_2 - m_6\| + \|m_3 - m_5\|}{3 \|m_0 - m_4\|}$$
Sustained $\mathrm{MAR} > \tau_{\mathrm{MAR}}$ (default `0.65`) for $\ge 1.8$ s flags yawning rather than transient speech.

### 3.3 Head Pose Estimation
Six canonical facial landmarks (nose tip, chin, outer eye corners, mouth corners) are fitted to a generic 3D head model via `cv2.solvePnP` to recover **yaw**, **pitch**, and **roll** angles in degrees.

### 3.4 YOLO Alcohol-Container Detection & Behavioural Fusion
YOLOv8/YOLO11 detects visible containers (`bottle`, `wine glass`, `cup`, and custom fine-tuned alcohol container classes). A standalone cup/bottle is insufficient for an alcohol warning; **multi-indicator fusion** combines:
- Container persistence over a 30 s window,
- Head sway variance (yaw/roll standard deviation),
- Lateral drift and abnormal tilt duration.

### 3.5 Potential Cardiac/Medical Distress Detection
Tracks:
- Sudden downward nose/head velocity spike,
- Sustained forward/lateral droop beyond calibrated pitch/roll thresholds,
- Visual unresponsiveness (near-zero facial motion and zero blinks for $\ge 6.0$ s).

### 3.6 Temporal Risk Scoring
Composite score $S \in [0, 100]$:
$$S = \mathrm{clip}\!\left(w_d S_{\mathrm{drowsy}} + w_a S_{\mathrm{alcohol}} + w_m S_{\mathrm{distress}} + \text{synergy}, 0, 100\right)$$
With strict per-category **persistence timers** and **alert cooldowns** to eliminate flicker-induced alerts.

---

## Chapter 4: System Design & Implementation

- **Backend:** FastAPI, WebSockets, SQLAlchemy ORM (PostgreSQL / MySQL / SQLite), OpenCV, MediaPipe, Ultralytics YOLO, PBKDF2-SHA256 + HS256 JWT.
- **Frontend:** React.js (Vite), Tailwind CSS, Chart.js, Web Audio API tiered alert synthesizer, `getUserMedia` live camera feed + HTML5 Canvas overlay.
- **ML Pipeline:** Training scripts (`ml/training/`), Colab notebooks (`ml/notebooks/`), evaluation & lighting stress tests (`ml/evaluation/`).
- **Testing:** Automated `pytest` suite covering geometry math, temporal risk rules, false-positive suppression, alert routing, detector degradation, and auth security helpers.

---

## Chapter 5: Experimental Protocol & Evaluation Plan

To ensure reproducible, leakage-free reporting:
1. Split all video datasets (**UTA-RLDD**, **YawDD**, **NTHU-DDD**) **by subject ID**.
2. Compare **YOLOv8n, YOLOv8s, YOLO11n, YOLO11s** on the exact same held-out alcohol-container test split (`ml/evaluation/evaluate_yolo.py`).
3. Measure precision, recall, F1-score, mAP@0.5, mAP@0.5:0.95, single-frame latency (ms), end-to-end FPS, and parameter count / weight size (MB).
4. Run `ml/evaluation/lighting_stress_test.py` across bright, normal, dim, and high-contrast glare conditions.

### Results Table *(Populate with real outputs from `ml/evaluation/` — do NOT fabricate values)*

| Model | Task | Precision | Recall | F1 | mAP@0.5 | Inference (ms) | FPS | Size (MB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| YOLOv8n | Alcohol container | TBD | TBD | TBD | TBD | TBD | TBD | TBD |
| YOLOv8s | Alcohol container | TBD | TBD | TBD | TBD | TBD | TBD | TBD |
| YOLO11n | Alcohol container | TBD | TBD | TBD | TBD | TBD | TBD | TBD |
| YOLO11s | Alcohol container | TBD | TBD | TBD | TBD | TBD | TBD | TBD |
| Eye-State CNN | Open/Closed eye | TBD | TBD | TBD | N/A | TBD | TBD | TBD |

---

## Chapter 6: Privacy, Security, Ethics & Limitations

- **Zero Raw Video Retention:** Default `STORE_RAW_VIDEO=false` ensures driver video never touches disk.
- **Explainability:** Every persisted `Incident` stores `explanation_json` listing the exact triggers, thresholds, and durations.
- **Non-Diagnostic Integrity:** Every alcohol and distress alert carries a mandatory non-confirmation / non-diagnostic disclaimer in both the API payload and UI.
- **Bias & Fairness:** Evaluate eye/landmark accuracy across skin tones, glasses, facial hair, and age groups before any real-world deployment.
- **Dry-Run Transparency:** Notification logs clearly distinguish `sent` vs `dry_run` (no credentials configured).

---

## Chapter 7: Conclusion & Future Scope

This project establishes an extensible, research-ready DMS architecture bridging real-time computer vision, temporal risk fusion, full-stack web engineering, and responsible AI disclaimers. Future work includes NIR/IR camera support, driver-specific baseline EAR auto-calibration, CAN-bus steering/lane-departure telemetry fusion, TensorRT INT8 edge deployment (NVIDIA Jetson), and optional wearable BLE heart-rate sensor integration for clinically grounded cardiac monitoring.

---

## References

1. Soukupová, T., & Čech, J. (2016). Real-Time Eye Blink Detection using Facial Landmarks. *21st Computer Vision Winter Workshop*.
2. Dinges, D. F., & Grace, R. (1998). PERCLOS: A Valid Psychophysiological Measure of Alertness. *NHTSA Technical Report*.
3. Lugaresi, C., et al. (2019). MediaPipe: A Framework for Building Perception Pipelines. *arXiv:1906.08172*.
4. Jocher, G., et al. (2023–2024). Ultralytics YOLOv8 / YOLO11 Documentation.
5. Abtahi, S., et al. (2014). YawDD: A Yawning Detection Dataset. *ACM MMSys*.
6. Ghoddoosian, R., et al. (2019). A Realistic Dataset and Baseline Temporal Model for Early Drowsiness Detection (UTA-RLDD). *CVPR Workshops*.
7. Fusek, R. (2018). Pupil Localization Using Geodesic Distance / MRL Eye Dataset. *ISVC*.
