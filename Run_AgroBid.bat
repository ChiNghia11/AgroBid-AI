@echo off
chcp 65001 >nul
title AgroBid AI - Full-Stack Launcher

echo ====================================================================
echo   AGROBID AI - KHOI DONG HE THONG DAY DU (AI + .NET 9 + NEXT.JS)
echo ====================================================================
echo.

REM 1. Xoa bien moi truong MSBuild do VS Code C# Dev Kit chen vao (tranh loi MSB4062 .NET 10 vs .NET 9)
set "CustomBeforeMicrosoftCommonTargets="
set "CustomAfterMicrosoftCommonTargets="
set "CustomBeforeMicrosoftCSharpTargets="
set "CustomAfterMicrosoftCSharpTargets="
set "EnableProjectDataOnBuild=false"

REM 2. Luon dat lai .env.local ve localhost khi chay cuc bo (tranh dinh link Tunnel cu)
(
  echo NEXT_PUBLIC_API_BASE=http://localhost:5278
  echo NEXT_PUBLIC_AI_BASE=http://localhost:8000
) > "%~dp0src\AgroBid.Frontend\.env.local"

REM 3. Don tien trinh cu dang chiem cong 3000 / 5278 / 8000 (tranh loi EADDRINUSE)
echo [0/3] Kiem tra va giai phong cong 8000, 5278, 3000 neu dang bi chiem...
powershell -NoProfile -Command "foreach ($port in 8000,5278,3000) { $pids = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique; foreach ($p in $pids) { if ($p -gt 0) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue } } }" >nul 2>&1

echo [1/3] Khoi dong Python AI Microservice (YOLOv11n + OpenCLIP) tai cong 8000...
start "AgroBid AI Service (:8000)" /D "%~dp0src\AgroBid.AiService" cmd /k ".\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000"

echo [2/3] Khoi dong Backend .NET 9 (SignalR + SQL Server AgroBidDb) tai cong 5278...
start "AgroBid Backend (.NET 9 :5278)" /D "%~dp0src\AgroBid.Backend\AgroBid.Presentation" cmd /k "set CustomBeforeMicrosoftCommonTargets=& set CustomAfterMicrosoftCommonTargets=& set EnableProjectDataOnBuild=false& dotnet run -p:EnableProjectDataOnBuild=false"

echo [3/3] Khoi dong Frontend Next.js (App Router + SignalR) tai cong 3000...
start "AgroBid Frontend (Next.js :3000)" /D "%~dp0src\AgroBid.Frontend" cmd /k "npm run dev"

echo Dang doi Backend (:5278) va Frontend (:3000) khoi dong hoan tat...
powershell -NoProfile -Command "$deadline = (Get-Date).AddSeconds(35); while ((Get-Date) -lt $deadline) { try { $b = Invoke-WebRequest -Uri 'http://127.0.0.1:5278/api/v1/sessions/active' -UseBasicParsing -TimeoutSec 2; $f = Invoke-WebRequest -Uri 'http://127.0.0.1:3000' -UseBasicParsing -TimeoutSec 2; if ($b.StatusCode -eq 200 -and $f.StatusCode -eq 200) { break } } catch {}; Start-Sleep -Seconds 1 }"
start "" "http://localhost:3000"
echo.
echo Da khoi dong tat ca dich vu:
echo  - Cho cong khai (Khach / Thuong lai) : http://localhost:3000
echo  - Dang nhap (Phan quyen 4 vai tro)   : http://localhost:3000/login
echo  - Cong Quan tri (Admin)              : http://localhost:3000/admin
echo  - Kenh Nha vuon (Farmer)             : http://localhost:3000/farmer
echo  - Dieu phoi Van chuyen (Logistics)   : http://localhost:3000/logistics
echo  - Backend .NET 9 API                 : http://localhost:5278
echo  - Python AI Vision                   : http://localhost:8000/health
pause
