@echo off
title AI Driver Monitoring Launcher
cd /d D:\driver-monitoring-system

if not exist ".env" copy ".env.example" ".env" >nul

echo Starting FastAPI Backend on http://localhost:8000 ...
start "DMS Backend" cmd /k "cd /d D:\driver-monitoring-system&&set PYTHONPATH=backend&&C:\Users\dell\anaconda3\envs\dms\python.exe -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"

echo Starting React Frontend on http://localhost:5173 ...
start "DMS Frontend" cmd /k "cd /d D:\driver-monitoring-system\frontend && npm run dev"

echo.
echo ============================================
echo   Frontend App: http://localhost:5173
echo   API Docs:     http://localhost:8000/docs
echo   Driver Login: driver@dms.local / Driver@123
echo   Admin Login:  admin@dms.local  / Admin@123
echo ============================================
echo.
timeout /t 4 >nul
start http://localhost:5173
