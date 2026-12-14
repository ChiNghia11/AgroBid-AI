@echo off
chcp 65001 >nul
title AgroBid - Reset Clean Demo Data (72h Defense Preset)

echo ====================================================================
echo   AGROBID - DON SACH DU LIEU RAC VA KHOI TAO BO MAU BAO VE (72 GIO)
echo ====================================================================
echo.

set "VENV_PY=%~dp0src\AgroBid.AiService\.venv\Scripts\python.exe"
set "SEED_SCRIPT=%~dp0scripts\seed_clean_demo.py"

if exist "%VENV_PY%" (
    "%VENV_PY%" "%SEED_SCRIPT%"
) else (
    python "%SEED_SCRIPT%"
)

if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [LOI] Qua trinh nap du lieu mau that bai. Vui long kiem tra Backend (:5278) va Python AI (:8000).
    pause
    exit /b %ERRORLEVEL%
)

echo.
echo [OK] San sang trinh dien bao ve do an tai http://localhost:3000
pause
