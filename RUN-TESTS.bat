@echo off
setlocal EnableExtensions
title Uji NETIZEN FC
cd /d "%~dp0"
call "%~dp0scripts\windows\find-node.bat"
if errorlevel 1 goto :fail
for %%D in ("%NFC_NODE%") do set "PATH=%%~dpD;%PATH%"
if not exist "node_modules\vitest" (
  echo.
  echo  Memasang alat uji dari registry npm resmi. Butuh internet, sekitar satu menit.
  call "%NFC_NPM%" ci --no-audit --no-fund
  if errorlevel 1 goto :fail
)
echo.
echo  1 dari 5  Pemeriksaan tipe TypeScript
call "%NFC_NPM%" run typecheck --silent
if errorlevel 1 goto :fail
echo.
echo  2 dari 5  Uji otomatis: fisika, engine, liga, karier, transfer, chat, database, server
call "%NFC_NPM%" test --silent
if errorlevel 1 goto :fail
echo.
echo  3 dari 5  Membangun ulang game
call "%NFC_NPM%" run build --silent
if errorlevel 1 goto :fail
echo.
echo  4 dari 5  Pemeriksaan di browser Chrome atau Edge
call "%NFC_NPM%" run test:browser --silent
if errorlevel 1 goto :fail
echo.
echo  5 dari 5  Simulasi 100 pertandingan tanpa gambar
call "%NFC_NPM%" run sim --silent -- 100
if errorlevel 1 goto :fail
echo.
echo  SEMUA UJI LULUS. Gambar hasil uji ada di folder test-results.
pause
exit /b 0

:fail
echo.
echo  ADA YANG GAGAL. Baca pesan di atas.
pause
exit /b 1
