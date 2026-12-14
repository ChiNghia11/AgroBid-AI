@echo off
chcp 65001 >nul
title AgroBid - Restore Local Mode

echo Khoi phuc file .env.local ve che do chay cuc bo (http://localhost:5278)...
(
  echo NEXT_PUBLIC_API_BASE=http://localhost:5278
  echo NEXT_PUBLIC_AI_BASE=http://localhost:8000
) > "%~dp0src\AgroBid.Frontend\.env.local"

echo Da khoi phuc .env.local thanh cong! Hay chay Run_AgroBid.bat de chay lai tren localhost.
pause
