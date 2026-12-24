@echo off
setlocal EnableExtensions
title Hentikan NETIZEN FC
cd /d "%~dp0"
call "%~dp0scripts\windows\find-node.bat"
if errorlevel 1 goto :end
"%NFC_NODE%" "%~dp0scripts\stop.mjs"
:end
timeout /t 4 >nul
