@echo off
setlocal EnableExtensions
title Dashboard admin NETIZEN FC
cd /d "%~dp0"
call "%~dp0scripts\windows\find-node.bat"
if errorlevel 1 goto :hold
"%NFC_NODE%" "%~dp0scripts\open.mjs" admin
if errorlevel 1 goto :hold
timeout /t 2 >nul
exit /b 0
:hold
pause
