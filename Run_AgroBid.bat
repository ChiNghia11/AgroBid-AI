@echo off
chcp 65001 >nul
title AgroBid AI - Full-Stack Launcher

echo ====================================================================
echo   AGROBID AI - KHOI DONG HE THONG DAY DU (AI + .NET 9 + NEXT.JS)
echo ====================================================================
echo.

echo [1/3] Khoi dong Python AI Microservice (YOLOv11n + OpenCLIP) tai cong 8000...
start "AgroBid AI Service (:8000)" /D "%~dp0src\AgroBid.AiService" cmd /k ".\.venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 8000"

echo [2/3] Khoi dong Backend .NET 9 (SignalR + SQL Server AgroBidDb) tai cong 5278...
start "AgroBid Backend (.NET 9 :5278)" /D "%~dp0src\AgroBid.Backend\AgroBid.Presentation" cmd /k "dotnet run"

echo [3/3] Khoi dong Frontend Next.js (App Router + SignalR) tai cong 3000...
start "AgroBid Frontend (Next.js :3000)" /D "%~dp0src\AgroBid.Frontend" cmd /k "npm run dev"

timeout /t 6 /nobreak >nul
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
