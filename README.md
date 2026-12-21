# Vision-Based Driver Monitoring and Alert System

**Using YOLO Deep Learning Models + MediaPipe Face Mesh for Detecting Sleep Deprivation, Alcohol-Related Impairment Risk, and Potential Medical Distress**

---

## Key Features

- **Modular Multi-Model Architecture (Right Model Per Task):**
  - **Drowsiness & Sleep Deprivation** (`backend/app/detectors/drowsiness.py`): MediaPipe Face Mesh (468 landmarks) → exact Eye Aspect Ratio (**EAR**), Mouth Aspect Ratio (**MAR**), blink rate/min, 60 s **PERCLOS**, and `cv2.solvePnP` head pose estimation.
  - **Alcohol-Related Impairment Risk** (`backend/app/detectors/alcohol.py`): **YOLOv8 / YOLO11** (`ultralytics`) container detection fused with behavioural head-sway & lateral-drift cues. Explicitly separates *suspected impairment risk* from confirmed alcohol consumption/BAC.
  - **Potential Cardiac / Medical Distress** (`backend/app/detectors/distress.py`): Temporal head droop, sudden downward drop velocity, lateral posture collapse, and visual unresponsiveness. Explicitly explains a camera **cannot diagnose a heart attack**.
- **False-Positive Suppression** (`backend/app/risk_engine.py`): Sliding temporal windows, persistence durations, per-category alert cooldowns, composite 0–100 risk score, and explainable factor breakdowns.
- **Full-Stack Web Application:**
  - **Frontend** (`frontend/`): React.js + Vite + Tailwind CSS + Chart.js + Web Audio API tiered alert synthesizer + live `getUserMedia` camera HUD.
  - **Backend** (`backend/`): FastAPI + WebSockets + SQLAlchemy (SQLite dev default, PostgreSQL/MySQL ready) + PBKDF2-SHA256 + HS256 JWT RBAC (`driver` / `admin`).
- **Privacy by Design:** `STORE_RAW_VIDEO=false` and `STORE_INCIDENT_SNAPSHOTS=false` by default — frames are processed strictly in memory.
- **No Fake Detections or Fabricated Benchmarks:** Missing ML dependencies (`mediapipe`, `ultralytics`) or unconfigured Twilio/SMTP credentials are reported honestly as `unavailable` / `dry_run`.

---

## Project Structure

```text
driver-monitoring-system/
├── frontend/src/
│   ├── pages/         # Login, Monitor, History, Admin
│   ├── components/    # VideoFeed, AlertBanner, Charts, RiskGauge, Navbar, DisclaimerBanner
│   └── services/      # api.js, ws.js, audioAlert.js
├── backend/app/
│   ├── main.py
│   ├── api/           # auth, drivers, incidents, monitoring, deps
│   ├── db/            # connection, models, schemas, seed
│   ├── detectors/     # geometry, drowsiness, alcohol, distress
│   ├── pipeline.py
│   ├── risk_engine.py
│   ├── alerts.py
│   └── security.py
├── ml/
│   ├── datasets/      # Public dataset guide
│   ├── notebooks/     # 3 Colab/Jupyter notebooks
│   ├── training/      # train_yolo.py, train_eye_cnn.py, YAML config
│   ├── evaluation/    # evaluate_yolo.py, evaluate_drowsiness.py, lighting_stress_test.py
│   └── weights/       # Trained model checkpoints (.pt)
├── tests/             # pytest automated suite
├── docs/              # ARCHITECTURE, UML_DIAGRAMS, FINAL_YEAR_REPORT, RESEARCH_PAPER
├── docker-compose.yml
└── README.md
```

---

## Quick Start

### 1. Backend (Recommended: Python 3.10 or 3.11)

```powershell
cd driver-monitoring-system
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
copy .env.example .env
set PYTHONPATH=backend
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

> **Local Dev Accounts** (auto-seeded on backend startup):
> - Driver: `driver@dms.local` / `Driver@123`
> - Admin: `admin@dms.local` / `Admin@123`

### 2. Frontend (Node.js 18+)

```powershell
cd driver-monitoring-system\frontend
npm install
npm run dev
```

Open `http://localhost:5173`. API requests and `/ws` WebSocket calls proxy automatically to `http://localhost:8000`.

### 3. Docker Compose (PostgreSQL + Backend + Frontend)

```bash
docker compose up --build
```

### 4. Run Automated Tests

```powershell
cd driver-monitoring-system
python -m pytest tests -v
```

---

## Implemented vs. Dry-Run / External Setup

| Feature | Status |
|---|---|
| EAR / MAR / `solvePnP` / PERCLOS / Sway math | **Implemented & unit-tested** |
| Temporal `RiskEngine` (persistence, cooldowns, disclaimers) | **Implemented & unit-tested** |
| Auth (PBKDF2-SHA256 + HS256 JWT + RBAC) | **Implemented & unit-tested** |
| FastAPI REST API + WebSocket gateway + SQLAlchemy ORM | **Implemented** (requires Python 3.10/3.11 + `requirements.txt` to run server) |
| React + Tailwind + Chart.js + Web Audio alert dashboard | **Implemented & build-verified** |
| MediaPipe Face Mesh live landmark detection | **Implemented adapter** (requires `mediapipe` installed; reports `unavailable` otherwise) |
| YOLOv8 / YOLO11 alcohol container detection | **Implemented adapter** (requires `ultralytics` + `.pt` weights in `ml/weights/`; reports `unavailable` otherwise) |
| SMS (Twilio) & Email (SMTP) emergency alerts | **Implemented adapters** (reports `dry_run` honestly until credentials are set in `.env`) |
| Trained dataset benchmark metrics | **Not fabricated** — run `ml/training/` + `ml/evaluation/` on Colab and record real scores |

---

## Documentation

- [System Architecture & DB Schema](docs/ARCHITECTURE.md)
- [UML Diagrams (Mermaid)](docs/UML_DIAGRAMS.md)
- [Final-Year Project Report](docs/FINAL_YEAR_REPORT.md)
- [IEEE-Style Research Paper Draft](docs/RESEARCH_PAPER.md)
- [Dataset Guide](ml/datasets/README.md)
