# Mengunduh Node.js 22 versi portabel dari situs resmi, memeriksa SHA-256, lalu mengekstrak ke runtime\node.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$runtime = Join-Path $root 'runtime'
$base = 'https://nodejs.org/dist/latest-v22.x'
$arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
$tmp = Join-Path $runtime 'unduhan'
try {
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null
  Write-Host '  Membaca daftar resmi dari nodejs.org...'
  $sums = (Invoke-WebRequest -UseBasicParsing "$base/SHASUMS256.txt").Content
  if ($sums -is [byte[]]) { $sums = [Text.Encoding]::UTF8.GetString($sums) }
  $line = ($sums -split "`n") | Where-Object { $_ -match "win-$arch\.zip\s*$" } | Select-Object -First 1
  if (-not $line) { throw 'Berkas Node.js untuk Windows tidak ditemukan di daftar resmi.' }
  $parts = $line.Trim() -split '\s+'
  $hash = $parts[0]; $name = $parts[1]
  $zip = Join-Path $tmp $name
  Write-Host "  Mengunduh $name..."
  Invoke-WebRequest -UseBasicParsing "$base/$name" -OutFile $zip
  $got = (Get-FileHash -Algorithm SHA256 $zip).Hash
  if ($got -ne $hash) { throw "Sidik SHA-256 tidak cocok. Berkas unduhan ditolak." }
  Write-Host '  Sidik SHA-256 cocok. Mengekstrak...'
  Expand-Archive -Path $zip -DestinationPath $tmp -Force
  $src = Join-Path $tmp ([IO.Path]::GetFileNameWithoutExtension($name))
  $dst = Join-Path $runtime 'node'
  if (Test-Path $dst) { Remove-Item -Recurse -Force $dst }
  Move-Item $src $dst
  Remove-Item -Recurse -Force $tmp
  Write-Host "  Node.js siap di $dst"
  exit 0
} catch {
  Write-Host "  Gagal: $($_.Exception.Message)" -ForegroundColor Red
  if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue }
  exit 1
}
