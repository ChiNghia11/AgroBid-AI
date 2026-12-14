@echo off
chcp 65001 >nul
title AgroBid - Share Public HTTPS Demo Link (Cloudflare Tunnel)

echo ====================================================================
echo   AGROBID - MO LINK HTTPS CONG KHAI CHO GIANG VIEN TEST (CLOUDFLARE)
echo ====================================================================
echo.
echo Luu y: Hay tat cua so Run_AgroBid.bat cu (neu dang mo) truoc khi chay!
echo.

set "VENV_PY=%~dp0src\AgroBid.AiService\.venv\Scripts\python.exe"
set "TUNNEL_SCRIPT=%~dp0scripts\share_demo_tunnel.py"

if exist "%VENV_PY%" (
    "%VENV_PY%" "%TUNNEL_SCRIPT%"
) else (
    python "%TUNNEL_SCRIPT%"
)

pause
