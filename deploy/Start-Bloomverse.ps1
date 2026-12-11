param([switch]$LocalOnly)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$runtime = (Resolve-Path (Join-Path $PSScriptRoot '../../server-runtime')).Path
$docker = Join-Path $env:LOCALAPPDATA 'Programs/DockerDesktop/resources/bin/docker.exe'
$ngrok = (Resolve-Path (Join-Path $PSScriptRoot '../../installers/ngrok/ngrok.exe')).Path
if (-not (Test-Path -LiteralPath (Join-Path $repo 'dist/index.html'))) { throw 'Build the frontend before starting.' }
Push-Location $runtime
try {
  & $docker compose -f docker-compose.yml -f docker-compose.private.yml up -d --wait
  if ($LASTEXITCODE -ne 0) { throw 'Docker stack did not become healthy. Start Docker Desktop and retry.' }
} finally { Pop-Location }

$listener = Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue
if ($listener) {
  $running = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $listener[0].OwningProcess)
  $pidFile = Join-Path $runtime 'frontend.pid'
  if (-not (Test-Path $pidFile) -or [int](Get-Content $pidFile) -ne $running.ProcessId -or $running.CommandLine -notmatch 'deploy[/\\]server\.mjs') {
    throw 'Port 8787 is already owned by another process. It was not changed.'
  }
} else {
  $node = (Get-Command node).Source
  $frontend = Start-Process -FilePath $node -ArgumentList 'deploy/server.mjs' -WorkingDirectory $repo -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtime 'frontend.log') -RedirectStandardError (Join-Path $runtime 'frontend-error.log') -PassThru
  $frontend.Id | Set-Content -LiteralPath (Join-Path $runtime 'frontend.pid')
}
$ready = $false
for ($attempt = 0; $attempt -lt 20; $attempt++) {
  try {
    $response = Invoke-WebRequest -Uri 'http://127.0.0.1:8787/online' -UseBasicParsing -TimeoutSec 2
    if ($response.StatusCode -eq 200) { $ready = $true; break }
  } catch { Start-Sleep -Milliseconds 500 }
}
if (-not $ready) { throw 'Local frontend did not become ready. Public tunnel was not started.' }
Write-Host 'Local garden: http://127.0.0.1:8787/online'
if ($LocalOnly) { return }
$config = Join-Path $runtime 'ngrok.yml'
if (-not (Test-Path -LiteralPath $config)) { throw 'Connect the ngrok account with Connect-Ngrok.ps1 first.' }
if (Get-NetTCPConnection -LocalPort 4040 -State Listen -ErrorAction SilentlyContinue) {
  throw 'An agent already listens on port 4040. It was not replaced; check the existing tunnel.'
}
& $ngrok config check --config $config *> $null
if ($LASTEXITCODE -ne 0) { throw 'Invalid ngrok configuration. Public tunnel was not started.' }
$arguments = 'http http://127.0.0.1:8787 --inspect=false --config "' + $config + '"'
$tunnel = Start-Process -FilePath $ngrok -ArgumentList $arguments -WorkingDirectory $runtime -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtime 'ngrok.log') -RedirectStandardError (Join-Path $runtime 'ngrok-error.log') -PassThru
$tunnel.Id | Set-Content -LiteralPath (Join-Path $runtime 'ngrok.pid')
for ($attempt = 0; $attempt -lt 30; $attempt++) {
  $tunnel.Refresh()
  if ($tunnel.HasExited) {
    $failureLog = [string](Get-Content -Raw -LiteralPath (Join-Path $runtime 'ngrok-error.log') -ErrorAction SilentlyContinue)
    $failureCode = [regex]::Match($failureLog, 'ERR_NGROK_[0-9]+').Value
    if ($failureCode -eq 'ERR_NGROK_15013') { throw 'Create the free dev domain at https://dashboard.ngrok.com/domains, then start again.' }
    throw ('ngrok stopped before connecting. Error code: ' + $failureCode)
  }
  try {
    $tunnels = Invoke-RestMethod -Uri 'http://127.0.0.1:4040/api/tunnels' -TimeoutSec 2
    $endpoint = $tunnels.tunnels | Where-Object { $_.public_url -like 'https://*' -and $_.config.addr -eq 'http://127.0.0.1:8787' } | Select-Object -First 1
    if ($endpoint) { Write-Host ('Public garden: ' + $endpoint.public_url + '/online'); return }
  } catch { }
  Start-Sleep -Milliseconds 500
}
throw 'No HTTPS endpoint was confirmed. The ngrok account or connection needs checking.'
