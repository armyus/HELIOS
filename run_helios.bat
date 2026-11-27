@echo off
title HELIOS Intelligence Suite Launcher
echo ===================================================
echo   Starting HELIOS AI Intelligence Suite
echo ===================================================
echo.

cd /d "%~dp0"

set "VENV_PY=%~dp0.venv\Scripts\python.exe"
if not exist "%VENV_PY%" (
    if exist "C:\Projects\HELIOS\.venv\Scripts\python.exe" (
        set "VENV_PY=C:\Projects\HELIOS\.venv\Scripts\python.exe"
    ) else (
        echo [ERROR] Virtual environment not found at .venv or C:\Projects\HELIOS\.venv!
        pause
        exit /b 1
    )
)

echo [1/3] Starting FastAPI Backend on http://127.0.0.1:8000 ...
start "HELIOS Backend (Port 8000)" cmd /k "cd /d "%~dp0" && "%VENV_PY%" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000"

echo [2/3] Starting Vite Frontend on http://127.0.0.1:5173 ...
start "HELIOS Frontend (Port 5173)" cmd /k "cd /d "%~dp0frontend" && npm run dev"

echo [3/3] Waiting for servers to initialize...
timeout /t 3 /nobreak > nul

echo.
echo ===================================================
echo   HELIOS is LIVE and READY!
echo   Backend API:  http://127.0.0.1:8000
echo   Frontend UI:  http://127.0.0.1:5173
echo ===================================================
echo.
echo Opening browser to http://127.0.0.1:5173 ...
start http://127.0.0.1:5173
