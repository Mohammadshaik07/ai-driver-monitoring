# One-click launcher for Vision-Based Driver Monitoring & Alert System
# Launches FastAPI backend (Python 3.11 conda env 'dms') + Vite React frontend

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$CondaPython = "C:\Users\dell\anaconda3\envs\dms\python.exe"

if (-not (Test-Path $CondaPython)) {
    Write-Host "Conda environment 'dms' not found at $CondaPython" -ForegroundColor Red
    exit 1
}

if (-not (Test-Path "$Root\.env")) {
    Copy-Item "$Root\.env.example" "$Root\.env"
}

Write-Host "Starting FastAPI backend on http://localhost:8000 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$Root'; `$env:PYTHONPATH='backend'; & '$CondaPython' -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"
)

Write-Host "Starting React frontend on http://localhost:5173 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$Root\frontend'; npm run dev"
)

Write-Host ""
Write-Host "Backend API Docs: http://localhost:8000/docs" -ForegroundColor Green
Write-Host "Frontend App:     http://localhost:5173" -ForegroundColor Green
Write-Host "Demo Driver:      driver@dms.local / Driver@123" -ForegroundColor Yellow
Write-Host "Demo Admin:       admin@dms.local  / Admin@123" -ForegroundColor Yellow
