@echo off
rem Mencari Node.js 22.13 atau lebih baru. Hasil: variabel NFC_NODE dan NFC_NPM.
set "NFC_NODE="
set "NFC_NPM="
for %%I in ("%~dp0..\..") do set "NFC_ROOT_DIR=%%~fI"

if exist "%NFC_ROOT_DIR%\runtime\node\node.exe" (
  set "NFC_NODE=%NFC_ROOT_DIR%\runtime\node\node.exe"
  set "NFC_NPM=%NFC_ROOT_DIR%\runtime\node\npm.cmd"
  goto :check
)
for /f "delims=" %%N in ('where node 2^>nul') do (
  if not defined NFC_NODE set "NFC_NODE=%%N"
)
if defined NFC_NODE (
  for %%D in ("%NFC_NODE%") do set "NFC_NPM=%%~dpDnpm.cmd"
)
if not defined NFC_NODE if exist "%ProgramFiles%\nodejs\node.exe" (
  set "NFC_NODE=%ProgramFiles%\nodejs\node.exe"
  set "NFC_NPM=%ProgramFiles%\nodejs\npm.cmd"
)
if not defined NFC_NODE goto :missing

:check
"%NFC_NODE%" -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)" 2>nul
if errorlevel 1 goto :old
exit /b 0

:old
echo.
echo  Node.js di komputer ini terlalu lama. NETIZEN FC butuh versi 22.13 atau lebih baru.
goto :offer

:missing
echo.
echo  Node.js belum terpasang di komputer ini. NETIZEN FC membutuhkannya untuk berjalan.

:offer
echo.
echo  Game bisa mengunduh Node.js resmi dari nodejs.org sekitar 35 MB dan menyimpannya
echo  hanya di dalam folder ini, yaitu runtime\node. Tidak ada yang dipasang ke Windows.
echo.
choice /c YT /n /m "  Unduh sekarang? Tekan Y untuk ya, T untuk tidak: "
if errorlevel 2 goto :manual
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0get-node.ps1"
if errorlevel 1 goto :manual
set "NFC_NODE=%NFC_ROOT_DIR%\runtime\node\node.exe"
set "NFC_NPM=%NFC_ROOT_DIR%\runtime\node\npm.cmd"
exit /b 0

:manual
echo.
echo  Pasang Node.js versi LTS dari https://nodejs.org lalu jalankan berkas ini lagi.
exit /b 1
