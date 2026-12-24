@echo off
setlocal EnableExtensions
title Layar siaran NETIZEN FC
cd /d "%~dp0"
call "%~dp0scripts\windows\find-node.bat"
if errorlevel 1 goto :hold
"%NFC_NODE%" "%~dp0scripts\open.mjs" broadcast
if errorlevel 1 goto :hold
timeout /t 2 >nul
exit /b 0
:hold
pause
