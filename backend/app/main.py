"""FastAPI application entry point for AI Driver Monitoring.

Includes:
- Branded dark emerald-teal Backend Control Hub at `/`
- Custom dark-themed Swagger UI at `/docs`
- REST API routers + WebSocket live monitoring gateway
"""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import HTMLResponse

from app.api import auth, drivers, incidents, monitoring
from app.config import settings
from app.db.connection import SessionLocal, init_db
from app.db.seed import seed_default_users


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        seed_default_users(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    lifespan=lifespan,
    docs_url=None,  # Replaced with branded dark cockpit Swagger UI below
    description=(
        "Hybrid multi-model AI Driver Monitoring API using MediaPipe Face Mesh "
        "(EAR/MAR/head pose), YOLOv8 ONNX/PyTorch (container detection), temporal "
        "posture unresponsiveness analysis, and explainable risk scoring."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/", response_class=HTMLResponse, include_in_schema=False)
def backend_control_hub() -> HTMLResponse:
    caps = monitoring.pipeline.get_capabilities()
    drowsy_ok = caps["drowsiness"]["available"]
    yolo_ok = caps["alcohol_risk"]["yolo_available"]
    distress_ok = caps["cardiac_distress"]["available"]
    yolo_msg = caps["alcohol_risk"]["message"]
    drowsy_msg = caps["drowsiness"]["message"]

    def badge(ok: bool, text_ok: str = "ACTIVE", text_off: str = "OFFLINE") -> str:
        if ok:
            return f'<span class="pill ok"><span class="dot ok"></span>{text_ok}</span>'
        return f'<span class="pill off"><span class="dot off"></span>{text_off}</span>'

    html = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{settings.app_name} — Backend Control Hub</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet" />
  <style>
    * {{ box-sizing: border-box; margin: 0; padding: 0; }}
    body {{
      font-family: Inter, system-ui, sans-serif;
      background:
        radial-gradient(ellipse 80% 50% at 12% -10%, rgba(20,184,166,.20), transparent 60%),
        radial-gradient(ellipse 65% 45% at 88% 5%, rgba(13,148,136,.14), transparent 55%),
        linear-gradient(to right, rgba(27,61,62,.16) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(27,61,62,.16) 1px, transparent 1px),
        #061314;
      background-size: 100% 100%, 100% 100%, 44px 44px, 44px 44px, 100% 100%;
      color: #f1f5f9;
      min-height: 100vh;
      padding: 32px 20px 60px;
    }}
    .wrap {{ max-width: 1120px; margin: 0 auto; }}
    .nav {{
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
      gap: 16px; padding: 16px 22px; margin-bottom: 28px;
      background: rgba(11,30,31,.88); border: 1px solid #1b3d3e; border-radius: 18px;
      backdrop-filter: blur(12px);
    }}
    .brand {{ display: flex; align-items: center; gap: 12px; }}
    .logo {{
      width: 42px; height: 42px; border-radius: 12px;
      background: linear-gradient(135deg, #2dd4bf, #0d9488);
      display: grid; place-items: center; color: #061314; font-weight: 900; font-size: 18px;
      box-shadow: 0 0 24px -6px rgba(20,184,166,.6);
    }}
    .actions {{ display: flex; flex-wrap: wrap; gap: 10px; }}
    .btn {{
      text-decoration: none; font-size: 13px; font-weight: 600;
      padding: 9px 16px; border-radius: 11px; transition: .15s;
      display: inline-flex; align-items: center; gap: 6px;
    }}
    .btn-primary {{ background: linear-gradient(90deg, #0d9488, #14b8a6); color: #fff; box-shadow: 0 0 20px -6px rgba(20,184,166,.55); }}
    .btn-primary:hover {{ filter: brightness(1.1); }}
    .btn-ghost {{ background: #102a2b; border: 1px solid #1b3d3e; color: #e2e8f0; }}
    .btn-ghost:hover {{ border-color: #2dd4bf; color: #fff; }}
    .hero {{
      padding: 32px; border-radius: 22px; margin-bottom: 22px;
      background: linear-gradient(135deg, rgba(11,30,31,.94), rgba(16,42,43,.75));
      border: 1px solid #1b3d3e;
    }}
    .hero h1 {{ font-size: clamp(26px, 4vw, 38px); font-weight: 800; line-height: 1.15; margin: 14px 0 10px; }}
    .hero h1 span {{ color: #2dd4bf; }}
    .hero p {{ color: #cbd5e1; max-width: 720px; font-size: 14px; line-height: 1.6; }}
    .pill {{
      display: inline-flex; align-items: center; gap: 6px;
      font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase;
      padding: 4px 10px; border-radius: 999px;
    }}
    .pill.ok {{ background: rgba(16,185,129,.15); color: #6ee7b7; border: 1px solid rgba(16,185,129,.4); }}
    .pill.off {{ background: rgba(245,158,11,.14); color: #fcd34d; border: 1px solid rgba(245,158,11,.4); }}
    .dot {{ width: 7px; height: 7px; border-radius: 999px; }}
    .dot.ok {{ background: #34d399; box-shadow: 0 0 8px #34d399; }}
    .dot.off {{ background: #fbbf24; }}
    .grid {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; margin-bottom: 22px; }}
    .card {{
      background: rgba(11,30,31,.86); border: 1px solid #1b3d3e; border-radius: 18px;
      padding: 20px; transition: .2s;
    }}
    .card:hover {{ border-color: rgba(45,212,191,.45); }}
    .card h3 {{ font-size: 14px; font-weight: 700; margin-bottom: 6px; }}
    .card p {{ font-size: 12px; color: #94a3b8; line-height: 1.5; }}
    .endpoints {{
      background: rgba(11,30,31,.88); border: 1px solid #1b3d3e; border-radius: 18px; padding: 22px;
    }}
    .endpoints h2 {{ font-size: 15px; font-weight: 700; margin-bottom: 14px; color: #2dd4bf; }}
    table {{ width: 100%; border-collapse: collapse; font-size: 12.5px; }}
    th, td {{ text-align: left; padding: 10px 8px; border-bottom: 1px solid rgba(27,61,62,.55); }}
    th {{ color: #94a3b8; font-weight: 600; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; }}
    .method {{ font-family: "JetBrains Mono", monospace; font-weight: 700; font-size: 11px; padding: 3px 8px; border-radius: 6px; }}
    .GET {{ background: rgba(45,212,191,.16); color: #5eead4; }}
    .POST {{ background: rgba(59,130,246,.18); color: #93c5fd; }}
    .DELETE {{ background: rgba(244,63,94,.18); color: #fda4af; }}
    .WS {{ background: rgba(168,85,247,.18); color: #d8b4fe; }}
    code {{ font-family: "JetBrains Mono", monospace; color: #e2e8f0; }}
    .foot {{ margin-top: 20px; text-align: center; font-size: 12px; color: #64748b; }}
  </style>
</head>
<body>
  <div class="wrap">
    <nav class="nav">
      <div class="brand">
        <div class="logo">AI</div>
        <div>
          <div style="font-weight:800;font-size:15px;">{settings.app_name}</div>
          <div style="font-size:11px;color:#94a3b8;">FastAPI Backend Control Hub &bull; v{settings.app_version}</div>
        </div>
      </div>
      <div class="actions">
        <a class="btn btn-primary" href="/docs">Open API Explorer (/docs)</a>
        <a class="btn btn-ghost" href="/redoc">ReDoc</a>
        <a class="btn btn-ghost" href="/health">Health JSON</a>
        <a class="btn btn-ghost" href="http://localhost:5173" target="_blank">Launch Cockpit UI</a>
      </div>
    </nav>

    <section class="hero">
      {badge(True, "BACKEND ONLINE", "OFFLINE")}
      <h1>Real-Time Vision AI <span>Engine &amp; REST API</span></h1>
      <p>
        Hybrid multi-model backend powering live drowsiness detection (MediaPipe Face Mesh),
        alcohol-container risk detection (YOLOv8 ONNX / OpenCV DNN), and posture/unresponsiveness
        medical distress monitoring with temporal false-positive suppression.
      </p>
    </section>

    <div class="grid">
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <h3>MediaPipe Face Mesh</h3>
          {badge(drowsy_ok)}
        </div>
        <p>{drowsy_msg}</p>
      </div>
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <h3>YOLOv8 Container AI</h3>
          {badge(yolo_ok)}
        </div>
        <p>{yolo_msg}</p>
      </div>
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <h3>Posture &amp; Distress Guard</h3>
          {badge(distress_ok)}
        </div>
        <p>Calibrated forward droop, lateral collapse &amp; EMA-smoothed unresponsiveness timer.</p>
      </div>
    </div>

    <section class="endpoints">
      <h2>Core API &amp; WebSocket Endpoints</h2>
      <table>
        <thead>
          <tr><th>Method</th><th>Endpoint</th><th>Purpose</th></tr>
        </thead>
        <tbody>
          <tr><td><span class="method GET">GET</span></td><td><code>/health</code></td><td>Server status &amp; privacy settings</td></tr>
          <tr><td><span class="method GET">GET</span></td><td><code>/api/monitor/status</code></td><td>Live AI detector capabilities &amp; thresholds</td></tr>
          <tr><td><span class="method WS">WS</span></td><td><code>/ws/monitor/{{session_id}}</code></td><td>Real-time frame analysis &amp; alert push stream</td></tr>
          <tr><td><span class="method POST">POST</span></td><td><code>/api/auth/login</code></td><td>Authenticate driver or admin (JWT HS256)</td></tr>
          <tr><td><span class="method POST">POST</span></td><td><code>/api/drivers/me/photo</code></td><td>Upload profile photo (JPG/PNG/WebP, magic-byte verified)</td></tr>
          <tr><td><span class="method GET">GET</span></td><td><code>/api/incidents/analytics/summary</code></td><td>Scoped KPI &amp; Chart.js analytics summary</td></tr>
          <tr><td><span class="method DELETE">DELETE</span></td><td><code>/api/incidents/reset</code></td><td>Reset personal or fleet (admin) monitoring history</td></tr>
          <tr><td><span class="method GET">GET</span></td><td><code>/api/incidents/export/csv</code></td><td>Download incident report CSV</td></tr>
        </tbody>
      </table>
    </section>

    <div class="foot">
      Privacy-by-design: raw video is processed strictly in memory (<code>STORE_RAW_VIDEO={settings.store_raw_video}</code>).
      Alerts are non-diagnostic assistive safety warnings.
    </div>
  </div>
</body>
</html>"""
    return HTMLResponse(content=html)


@app.get("/docs", include_in_schema=False)
def custom_swagger_ui() -> HTMLResponse:
    base = get_swagger_ui_html(
        openapi_url=app.openapi_url,
        title=f"{settings.app_name} — API Docs",
        swagger_ui_parameters={"docExpansion": "list", "filter": True},
    )
    dark_css = """
    <style>
      body { background: #061314 !important; color: #f1f5f9 !important; }
      .swagger-ui .topbar { background: linear-gradient(90deg, #0b1e1f, #102a2b) !important; border-bottom: 1px solid #1b3d3e; padding: 12px 0; }
      .swagger-ui .topbar a span { color: #2dd4bf !important; font-weight: 800; }
      .swagger-ui .info .title, .swagger-ui .info p, .swagger-ui .opblock-tag { color: #f1f5f9 !important; }
      .swagger-ui .info a { color: #2dd4bf !important; }
      .swagger-ui .scheme-container { background: #0b1e1f !important; box-shadow: none !important; border: 1px solid #1b3d3e; border-radius: 12px; }
      .swagger-ui .opblock { background: #0b1e1f !important; border-color: #1b3d3e !important; border-radius: 12px !important; }
      .swagger-ui .opblock .opblock-summary-description,
      .swagger-ui .opblock .opblock-summary-path { color: #e2e8f0 !important; }
      .swagger-ui .opblock-body, .swagger-ui .model-box, .swagger-ui section.models { background: #081819 !important; color: #e2e8f0 !important; border-color: #1b3d3e !important; }
      .swagger-ui .btn.execute { background: #14b8a6 !important; border-color: #14b8a6 !important; color: #fff !important; font-weight: 700; }
      .swagger-ui .btn.authorize { border-color: #2dd4bf !important; color: #2dd4bf !important; }
      .swagger-ui input, .swagger-ui select, .swagger-ui textarea { background: #061314 !important; color: #f8fafc !important; border-color: #1b3d3e !important; }
      .swagger-ui table thead tr th, .swagger-ui .parameter__name, .swagger-ui .response-col_status, .swagger-ui .response-col_description, .swagger-ui label, .swagger-ui h4, .swagger-ui h5 { color: #e2e8f0 !important; }
      .swagger-ui .filter .operation-filter-input { background: #0b1e1f !important; color: #fff !important; border: 1px solid #1b3d3e !important; border-radius: 8px; }
    </style>
    <div style="background:#0b1e1f;border-bottom:1px solid #1b3d3e;padding:10px 24px;display:flex;justify-content:space-between;align-items:center;font-family:Inter,sans-serif;">
      <a href="/" style="color:#2dd4bf;text-decoration:none;font-weight:700;font-size:13px;">&larr; Back to Backend Control Hub</a>
      <a href="http://localhost:5173" target="_blank" style="background:#14b8a6;color:#fff;text-decoration:none;padding:6px 14px;border-radius:8px;font-size:12px;font-weight:700;">Open Cockpit Frontend</a>
    </div>
    """
    html = base.body.decode("utf-8").replace("</head>", dark_css + "</head>", 1)
    return HTMLResponse(content=html)


@app.get("/health", tags=["System"])
def health_check() -> dict:
    return {
        "status": "ok",
        "app": settings.app_name,
        "version": settings.app_version,
        "privacy_store_raw_video": settings.store_raw_video,
    }


app.include_router(auth.router)
app.include_router(drivers.router)
app.include_router(incidents.router)
app.include_router(monitoring.router)
