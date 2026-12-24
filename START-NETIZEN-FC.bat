@echo off
setlocal EnableExtensions
title NETIZEN FC
cd /d "%~dp0"
echo.
echo  NETIZEN FC - Dari Kolom Komentar Menjadi Legenda
echo.
call "%~dp0scripts\windows\find-node.bat"
if errorlevel 1 goto :fail
"%NFC_NODE%" "%~dp0scripts\launch.mjs" %*
if errorlevel 1 goto :fail
exit /b 0

:fail
echo.
echo  NETIZEN FC tidak bisa dijalankan. Baca pesan di atas.
pause
exit /b 1
