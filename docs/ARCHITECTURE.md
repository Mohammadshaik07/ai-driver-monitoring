# System Architecture & Technical Design

**Project Title:** Vision-Based Driver Monitoring and Alert System Using YOLO Deep Learning Models for Detecting Sleep Deprivation, Alcohol Intake, and Heart Attack Risks

---

## 1. Design Philosophy: Right Model for Each Task

Rather than forcing every visual task into a single object detector, the system employs a **modular multi-model hybrid pipeline**:

| Risk Domain | Primary Method / Model | Why This Model? | Secondary / Fusion Signals |
|---|---|---|---|
| **Drowsiness & Sleep Deprivation** | MediaPipe Face Mesh (468 3D landmarks) + geometric EAR, MAR, `solvePnP` head pose (+ optional Eye-State CNN) | Sub-millisecond landmark tracking handles subtle micro-sleeps, blink rates, PERCLOS, and yawn duration far more accurately than bounding-box object detection alone. | PERCLOS (60s window), blink frequency/min, pitch droop, yawn frequency |
| **Alcohol-Related Impairment Risk** | YOLOv8 / YOLO11 (`ultralytics`) object detection on alcohol containers (bottle, wine glass, can, cup) | Real-time anchor-free object detection excels at localizing small/occluded containers inside the cabin at high FPS. | Multi-indicator behavioural fusion: erratic head sway, lateral drift, prolonged abnormal gaze/tilt. **Never claims confirmed intoxication.** |
| **Potential Cardiac / Medical Distress** | MediaPipe Face Mesh + optional MediaPipe Pose (nose, shoulders, torso inclination) | Skeletal/facial posture dynamics capture sudden collapse, sustained head droop, and visual unresponsiveness over time. | Zero-motion timer, zero-blink timer, sudden vertical drop velocity. **Explicitly states a camera cannot diagnose a heart attack.** |
| **False-Positive Suppression** | Deterministic Temporal `RiskEngine` (sliding windows, persistence durations, hysteresis, cooldowns) | Single-frame artifacts (lighting flicker, talking, checking mirrors) must not trigger false emergencies. | Weighted composite score (0–100), severity tiers, explainable factor breakdown |

---

## 2. High-Level Architecture Diagram

```mermaid
flowchart LR
    subgraph Client["React.js Frontend (Vite + Tailwind + Chart.js)"]
        CAM["Webcam / Camera\n(getUserMedia)"]
        UI["Monitor / History / Admin\nDashboards"]
        AUD["Web Audio API\nTiered Alert Synthesizer"]
    end

    subgraph API["FastAPI Backend (Python)"]
        AUTH["Auth & RBAC\n(JWT + PBKDF2/Bcrypt)"]
        REST["REST API\n(/api/auth, /drivers, /incidents, /monitor)"]
        WS["WebSocket Gateway\n(/ws/monitor/{session_id})"]
        ENG["Risk Assessment Engine\n(Temporal Windows + Hysteresis)"]
        ALR["Alert Manager\n(Deduplication, SMS/SMTP Adapters)"]
    end

    subgraph CV["Modular Computer Vision Pipeline"]
        PRE["OpenCV Frame Decoder\n& Lighting Stats"]
        DRW["drowsiness.py\nMediaPipe Face Mesh\nEAR / MAR / Head Pose"]
        ALC["alcohol.py\nYOLOv8 / YOLO11\nContainer + Pose Sway"]
        DIS["distress.py\nPosture Drop +\nUnresponsiveness"]
    end

    subgraph DB["Relational Database (SQLAlchemy)"]
        PG["PostgreSQL / MySQL\n(SQLite dev default)"]
    end

    CAM -- "JPEG frames (WS / REST)" --> WS
    UI <-- "JWT REST Calls" --> REST
    WS --> PRE
    PRE --> DRW
    PRE --> ALC
    PRE --> DIS
    DRW --> ENG
    ALC --> ENG
    DIS --> ENG
    ENG --> ALR
    ENG -- "Telemetry JSON + Risk Score" --> WS
    ALR -- "Push Alerts" --> WS
    WS --> UI
    WS --> AUD
    ALR --> PG
    REST --> PG
    AUTH --> PG
```

---

## 3. End-to-End System Workflow

1. Driver opens the React web app and authenticates (register/login) via JWT.
2. Driver clicks **Start Monitoring** on the `Monitor` page; browser requests webcam permission (`getUserMedia`).
3. Backend creates a `MonitoringSession` record and initializes per-session detector state (`EAR/MAR/pose` buffers, motion history, cooldown timers).
4. Frontend samples frames at a configurable rate (default 5–10 FPS over WebSocket; native camera preview stays smooth at 30 FPS).
5. `FrameAnalyzer` decodes each frame with OpenCV, computes luminance/lighting quality metadata, and runs:
   - `DrowsinessDetector` (MediaPipe Face Mesh → EAR, MAR, `solvePnP` yaw/pitch/roll, blink rate, PERCLOS).
   - `AlcoholRiskDetector` (YOLO container detection + behavioural pose sway metrics).
   - `DistressDetector` (vertical nose drop, sudden drop velocity, head tilt collapse, zero-motion/zero-blink duration).
6. `RiskEngine` updates sliding temporal windows and applies **minimum persistence thresholds** (e.g., closed eyes ≥ 1.5 s, yawn ≥ 1.8 s, distress unresponsiveness ≥ 6.0 s, alcohol risk requires container + behavioural cues or repeated container sightings).
7. Composite risk score (0–100) maps to 5 severity tiers: `NORMAL`, `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`.
8. When a tier crosses threshold and clears its cooldown window, `AlertManager`:
   - Records an `Incident` and `AlertLog` in the database.
   - Emits an explainable alert event (with exact triggers and mandatory medical/alcohol disclaimers) over WebSocket.
   - Dispatches emergency contact notification (Twilio SMS / SMTP email) when severity ≥ `HIGH` (or runs honestly labeled `dry_run` if credentials are not configured).
9. Frontend renders bounding boxes, telemetry gauges, risk score, alert banner, and Web Audio chime/siren.
10. Historical incidents feed `History` and `Admin` Chart.js dashboards and CSV exports.

---

## 4. Database Schema (Relational — PostgreSQL / MySQL / SQLite)

| Table | Purpose | Key Columns |
|---|---|---|
| `users` | Authentication & RBAC | `id`, `email` (unique), `password_hash`, `full_name`, `role` (`driver`/`admin`), `is_active`, `created_at` |
| `driver_profiles` | Driver-specific settings & vehicle metadata | `id`, `user_id` (FK), `license_number`, `vehicle_id`, `phone`, `baseline_ear`, `alert_sensitivity` |
| `emergency_contacts` | Escalation contacts per driver | `id`, `driver_id` (FK), `name`, `relationship`, `phone`, `email`, `priority` |
| `monitoring_sessions` | Active/past driving sessions | `id`, `driver_id` (FK), `started_at`, `ended_at`, `status`, `avg_fps`, `peak_risk_score`, `frames_processed`, `lighting_condition` |
| `incidents` | Persisted risk events with explainability | `id`, `session_id` (FK), `driver_id` (FK), `category` (`drowsiness`/`alcohol_risk`/`cardiac_distress`), `severity`, `risk_score`, `confidence`, `duration_seconds`, `summary`, `explanation_json`, `disclaimer`, `acknowledged`, `created_at` |
| `alert_logs` | Delivery audit trail for every notification | `id`, `incident_id` (FK), `channel` (`in_app`/`audio`/`sms`/`email`), `recipient`, `delivery_status` (`sent`/`dry_run`/`failed`), `error_message`, `sent_at` |
| `model_metrics` | Real measured evaluation benchmarks | `id`, `model_name`, `task`, `version`, `precision`, `recall`, `f1_score`, `map50`, `map50_95`, `inference_ms`, `fps`, `dataset_name`, `lighting_condition`, `evaluated_at` |

---

## 5. Folder Structure

```text
driver-monitoring-system/
├── frontend/src/
│   ├── pages/           # Login, Monitor, History, Admin
│   ├── components/      # VideoFeed, AlertBanner, Charts, Navbar, RiskGauge, MetricCard, DisclaimerBanner
│   └── services/        # api.js (REST), ws.js (WebSocket), audioAlert.js (Web Audio)
├── backend/app/
│   ├── main.py          # FastAPI entrypoint, CORS, lifecycle, health
│   ├── config.py        # Environment-backed settings
│   ├── security.py      # PBKDF2 password hashing & JWT HS256 helpers
│   ├── pipeline.py      # Frame orchestration & FPS/lighting metrics
│   ├── api/             # auth.py, drivers.py, incidents.py, monitoring.py
│   ├── db/              # connection.py, models.py, schemas.py, seed.py
│   ├── detectors/
│   │   ├── geometry.py  # Pure NumPy/OpenCV EAR, MAR, solvePnP, PERCLOS, sway
│   │   ├── drowsiness.py# MediaPipe Face Mesh + optional Eye-State CNN
│   │   ├── alcohol.py   # YOLOv8/YOLO11 container detector + behavioural cues
│   │   └── distress.py  # Posture drop, head droop, unresponsiveness
│   ├── risk_engine.py   # Sliding temporal windows, hysteresis, explainable scoring
│   └── alerts.py        # Alert deduplication, Twilio SMS & SMTP email adapters
├── ml/
│   ├── datasets/        # Dataset guide & download instructions
│   ├── notebooks/       # 3 Colab/Jupyter notebooks
│   ├── training/        # train_yolo.py, train_eye_cnn.py, YAML configs
│   ├── evaluation/      # evaluate_yolo.py, evaluate_drowsiness.py, lighting_stress_test.py
│   └── weights/         # Trained model checkpoints (.pt/.onnx/.h5)
├── tests/               # Unit & integration pytest suite
├── docs/                # ARCHITECTURE, UML_DIAGRAMS, FINAL_YEAR_REPORT, RESEARCH_PAPER
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## 6. Dataset Recommendations (Public & Legally Usable)

| Task | Dataset | License / Access | Notes |
|---|---|---|---|
| Eye state (Open / Closed) | **MRL Eye Dataset** (2018) | Research / Academic (free) | ~84,898 IR & RGB eye images across lighting, glasses, reflections |
| Drowsiness video | **UTA-RLDD** (Real-Life Drowsiness Dataset) | Academic request | 60 participants, 3 levels (alert, low vigilant, drowsy) — use **subject-wise** splits! |
| Yawning & talking | **YawDD** | Academic / Research | Dashboard & mirror camera videos with talking vs. yawning negatives |
| Driver drowsiness benchmark | **NTHU-DDD** | Academic request | Day/night IR, sunglasses, head nodding |
| Alcohol containers | **Open Images V7** (Bottle, Beer, Wine, Wine glass, Tin can) + **COCO 2017** (`bottle`, `wine glass`, `cup`) | CC BY 4.0 / CC BY 4.0 | Supplement with custom cabin-angle Roboflow Universe CC-licensed bottle/can datasets |
| Abnormal posture / slump | **NTU RGB+D** (selected fall/slump actions) / custom consented lab simulations | Academic request | Simulated slump/head-drop clips with informed consent for validation only |

> **Research Integrity:** Always split datasets by **subject ID** (not random frame splits) to avoid inflating validation metrics via near-duplicate video frames.

---

## 7. Security, Privacy & Transparency

- **Privacy-by-design:** `STORE_RAW_VIDEO=false` and `STORE_INCIDENT_SNAPSHOTS=false` by default — frames are processed **in memory** and immediately discarded. Only numerical telemetry and incident metadata are persisted.
- **No silent fake detections:** If optional ML packages (`mediapipe`, `ultralytics`) or trained weights are missing from the host Python environment, the backend reports `status: "unavailable"` honestly instead of fabricating numbers.
- **Clinical & legal disclaimers:**
  - *Alcohol:* Visual container detection + posture sway only indicate **suspected impairment risk**, never blood alcohol concentration (BAC) or confirmed consumption.
  - *Cardiac Distress:* A camera **cannot diagnose a heart attack**. Alerts indicate **possible medical distress / unresponsiveness** requiring immediate human/medical assessment.
- **Authentication:** Salted PBKDF2-SHA256 password hashing (works reliably with Python stdlib with zero native wheel issues; upgradeable to Argon2/bcrypt) + HMAC-SHA256 JWT bearer tokens + Role-Based Access Control (`driver` vs `admin`).
