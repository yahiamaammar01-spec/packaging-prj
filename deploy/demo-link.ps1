# Opens a temporary public demo link (Cloudflare Quick Tunnel) to the shop running on this PC.
# Usage (from the project folder):  powershell -ExecutionPolicy Bypass -File deploy\demo-link.ps1
# Keep this window open while the client uses the link. Ctrl+C closes the link.

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')

function Test-Port($port) { [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }
function Wait-Url($url, $seconds) {
  for ($i = 0; $i -lt $seconds; $i += 3) {
    try { Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 3 | Out-Null; return $true } catch { Start-Sleep 3 }
  }
  return $false
}

if (-not (Test-Port 8000)) {
  Write-Host 'Starting the API (new window)...'
  Start-Process powershell -ArgumentList '-NoExit', '-Command', "cd '$root\backend'; .\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000"
}
if (-not (Test-Port 4300)) {
  Write-Host 'Starting the demo website (new window)...'
  Start-Process powershell -ArgumentList '-NoExit', '-Command', "cd '$root\frontend'; `$env:NAPI_RS_FORCE_WASI='1'; npm run demo"
}

Write-Host 'Waiting for the site to be ready...'
if (-not (Wait-Url 'http://localhost:8000/health' 60)) { throw 'The API did not start: look at its window for the error.' }
if (-not (Wait-Url 'http://localhost:4300/' 180)) { throw 'The website did not start: look at its window for the error.' }
Write-Host 'Site ready on this PC: http://localhost:4300'

$cloudflared = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
if (-not $cloudflared) { $cloudflared = 'C:\Program Files (x86)\cloudflared\cloudflared.exe' }
if (-not (Test-Path $cloudflared)) { throw 'cloudflared is not installed: winget install --id Cloudflare.cloudflared' }

Write-Host ''
Write-Host 'Opening the public link. Look for the line  https://....trycloudflare.com  below and send it to the client.'
Write-Host 'Check it opens on your phone first (it can take 1-2 minutes). Ctrl+C closes the link.'
Write-Host ''
& $cloudflared tunnel --no-autoupdate --url http://localhost:4300
