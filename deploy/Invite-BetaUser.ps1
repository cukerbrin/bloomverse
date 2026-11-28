$ErrorActionPreference = 'Stop'
Write-Host 'Create one invited BLOOMVERSE account. No email is sent.'
$email = Read-Host 'Email used for sign-in'
$securePassword = Read-Host 'Initial password (12-128 characters)' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
  $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  $payload = @{ email = $email; password = $password } | ConvertTo-Json -Compress
  $payload | & node (Join-Path $PSScriptRoot 'create-beta-user.mjs')
  if ($LASTEXITCODE -ne 0) { throw 'Account setup did not complete.' }
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  $password = $null; $payload = $null
  $securePassword.Dispose()
}
