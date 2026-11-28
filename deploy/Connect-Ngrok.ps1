param([string]$RuntimeDirectory = (Join-Path $PSScriptRoot '../../server-runtime'))
$ErrorActionPreference = 'Stop'
$runtime = (Resolve-Path -LiteralPath $RuntimeDirectory).Path
$ngrok = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../installers/ngrok/ngrok.exe')).Path
$config = Join-Path $runtime 'ngrok.yml'
if (Test-Path -LiteralPath $config) { throw 'ngrok.yml already exists. Existing credentials have not been changed.' }
Write-Host 'Paste your ngrok Authtoken from https://dashboard.ngrok.com/get-started/your-authtoken'
Write-Host 'Input is hidden. The token stays in the private server-runtime directory, outside Git.'
$secureToken = Read-Host 'ngrok Authtoken' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
try {
  $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  if ($token -notmatch '^[a-zA-Z0-9_-]{20,200}$') { throw 'Invalid token format. No configuration was written.' }
  $quotedToken = ConvertTo-Json -InputObject $token -Compress
  $configuration = "version: `"3`"`nagent:`n  authtoken: $quotedToken`n  web_addr: 127.0.0.1:4040`n  remote_management: false`n"
  [IO.File]::WriteAllText($config, $configuration, [Text.UTF8Encoding]::new($false))
  & $ngrok config check --config $config *> $null
  if ($LASTEXITCODE -ne 0) { throw 'ngrok did not accept its configuration. The tunnel was not started.' }
  Write-Host 'Configuration saved and syntax checked. No public tunnel has been started yet.'
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  $token = $null; $quotedToken = $null; $configuration = $null
  $secureToken.Dispose()
}
