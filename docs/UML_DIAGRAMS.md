# UML Diagrams (Mermaid)

All diagrams use Mermaid syntax and render natively in GitHub, VS Code Markdown Preview, and Mermaid Live Editor.

---

## 1. Use Case Diagram

```mermaid
flowchart LR
    D["Driver"]
    A["Admin / Fleet Manager"]
    E["Emergency Contact"]

    subgraph System["Driver Monitoring & Alert System"]
        UC1(("Register / Login"))
        UC2(("Start / Stop\nLive Monitoring"))
        UC3(("View Real-Time Telemetry\n& Visual/Audio Alerts"))
        UC4(("Manage Profile &\nEmergency Contacts"))
        UC5(("View Personal\nIncident History"))
        UC6(("Manage Drivers &\nAcknowledge Alerts"))
        UC7(("View Analytics &\nModel Benchmarks"))
        UC8(("Receive Emergency\nSMS / Email Alert"))
    end

    D --> UC1
    D --> UC2
    D --> UC3
    D --> UC4
    D --> UC5

    A --> UC1
    A --> UC5
    A --> UC6
    A --> UC7

    UC3 -. "<<trigger>>" .-> UC8
    E --> UC8
```

---

## 2. Class Diagram (Backend Core)

```mermaid
classDiagram
    class FrameAnalyzer {
        +DrowsinessDetector drowsiness
        +AlcoholRiskDetector alcohol
        +DistressDetector distress
        +analyze_frame(frame_bgr, timestamp) FrameAnalysis
        +get_capabilities() dict
    }

    class DrowsinessDetector {
        +float ear_threshold
        +float mar_threshold
        +bool available
        +detect(frame_bgr, timestamp) DrowsinessResult
    }

    class AlcoholRiskDetector {
        +float confidence_threshold
        +bool available
        +detect(frame_bgr, pose, timestamp) AlcoholRiskResult
    }

    class DistressDetector {
        +float unresponsiveness_seconds
        +float pitch_drop_deg
        +bool available
        +detect(frame_bgr, face_result, timestamp) DistressResult
    }

    class RiskEngine {
        +RiskConfig config
        +dict states
        +evaluate(session_id, analysis, timestamp) RiskAssessment
        +reset_session(session_id) void
    }

    class AlertManager {
        +AlertConfig config
        +process_assessment(assessment, contacts) list~AlertEvent~
        -_send_sms(phone, message) dict
        -_send_email(email, subject, body) dict
    }

    class User {
        +int id
        +str email
        +str password_hash
        +str role
    }

    class MonitoringSession {
        +int id
        +int driver_id
        +datetime started_at
        +float avg_fps
        +float peak_risk_score
    }

    class Incident {
        +int id
        +int session_id
        +str category
        +str severity
        +float risk_score
        +str explanation_json
        +str disclaimer
    }

    FrameAnalyzer --> DrowsinessDetector
    FrameAnalyzer --> AlcoholRiskDetector
    FrameAnalyzer --> DistressDetector
    FrameAnalyzer ..> RiskEngine : feeds FrameAnalysis
    RiskEngine ..> AlertManager : triggers alerts
    User "1" --> "0..*" MonitoringSession
    MonitoringSession "1" --> "0..*" Incident
```

---

## 3. Sequence Diagram (Live Frame to Emergency Alert)

```mermaid
sequenceDiagram
    actor Driver
    participant UI as React Monitor UI
    participant WS as FastAPI WebSocket
    participant PA as FrameAnalyzer
    participant RE as RiskEngine
    participant AM as AlertManager
    participant DB as Database
    participant EC as Emergency Contact

    Driver->>UI: Click "Start Monitoring"
    UI->>WS: Connect /ws/monitor/{session_id}?token=JWT
    loop Every 100-200 ms (5-10 FPS)
        UI->>WS: Send JPEG frame (base64)
        WS->>PA: analyze_frame(bgr_image, ts)
        PA-->>WS: FrameAnalysis (EAR, MAR, pose, YOLO boxes, distress cues)
        WS->>RE: evaluate(session_id, analysis, ts)
        RE-->>WS: RiskAssessment (score 0-100, severity, triggered events)
        alt New alert clears persistence & cooldown
            WS->>AM: dispatch(events, emergency_contacts)
            AM->>DB: INSERT Incident & AlertLog
            opt severity >= HIGH
                AM->>EC: Send SMS / Email (or dry_run log)
            end
            AM-->>WS: AlertEvent[]
        end
        WS-->>UI: Telemetry JSON + boxes + active alerts
        UI->>Driver: Render overlays + AlertBanner + Web Audio alert
    end
```

---

## 4. Risk Engine State Machine

```mermaid
stateDiagram-v2
    [*] --> NORMAL
    NORMAL --> LOW : minor cue (blink spike / brief yawn)
    LOW --> MEDIUM : persistent drowsiness or single alcohol cue
    MEDIUM --> HIGH : prolonged eye closure (>=1.5s) or multi-indicator alcohol risk
    HIGH --> CRITICAL : unresponsiveness (>=6s) or severe sudden head drop + zero motion
    LOW --> NORMAL : clear window (>=5s normal)
    MEDIUM --> LOW : recovery hysteresis (>=4s)
    HIGH --> MEDIUM : recovery hysteresis (>=5s)
    CRITICAL --> HIGH : driver resumes motion + manual acknowledge
```

---

## 5. Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    USERS ||--o| DRIVER_PROFILES : has
    DRIVER_PROFILES ||--o{ EMERGENCY_CONTACTS : configures
    DRIVER_PROFILES ||--o{ MONITORING_SESSIONS : starts
    MONITORING_SESSIONS ||--o{ INCIDENTS : records
    DRIVER_PROFILES ||--o{ INCIDENTS : experiences
    INCIDENTS ||--o{ ALERT_LOGS : generates

    USERS {
        int id PK
        string email UK
        string password_hash
        string full_name
        string role
        bool is_active
        datetime created_at
    }
    DRIVER_PROFILES {
        int id PK
        int user_id FK
        string license_number
        string vehicle_id
        string phone
        float baseline_ear
        string alert_sensitivity
    }
    EMERGENCY_CONTACTS {
        int id PK
        int driver_id FK
        string name
        string relationship
        string phone
        string email
        int priority
    }
    MONITORING_SESSIONS {
        int id PK
        int driver_id FK
        datetime started_at
        datetime ended_at
        string status
        float avg_fps
        float peak_risk_score
        int frames_processed
        string lighting_condition
    }
    INCIDENTS {
        int id PK
        int session_id FK
        int driver_id FK
        string category
        string severity
        float risk_score
        float confidence
        float duration_seconds
        string summary
        text explanation_json
        text disclaimer
        bool acknowledged
        datetime created_at
    }
    ALERT_LOGS {
        int id PK
        int incident_id FK
        string channel
        string recipient
        string delivery_status
        text error_message
        datetime sent_at
    }
    MODEL_METRICS {
        int id PK
        string model_name
        string task
        string version
        float precision
        float recall
        float f1_score
        float map50
        float map50_95
        float inference_ms
        float fps
        string dataset_name
        string lighting_condition
        datetime evaluated_at
    }
```

---

## 6. Deployment Diagram

```mermaid
flowchart TB
    subgraph Browser["Driver / Admin Browser"]
        REACT["React SPA (Nginx / Vite)"]
    end

    subgraph Host["Docker Compose / Cloud VM"]
        FAST["FastAPI + Uvicorn\n(CPU / Optional CUDA GPU)"]
        WEIGHTS["Read-Only Volume\n/ml/weights/*.pt"]
        PG["PostgreSQL 16\nPersistent Volume"]
    end

    subgraph External["Optional External Providers"]
        TWILIO["Twilio SMS API"]
        SMTP["SMTP Email Server"]
    end

    REACT <-- "HTTPS / WSS" --> FAST
    FAST --> WEIGHTS
    FAST <-- "SQLAlchemy TCP 5432" --> PG
    FAST -. "Optional" .-> TWILIO
    FAST -. "Optional" .-> SMTP
```
