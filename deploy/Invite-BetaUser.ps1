$ErrorActionPreference = 'Stop'
try { $Host.UI.RawUI.WindowTitle = 'BLOOMVERSE - create account' } catch { }
Write-Host 'Create one invited BLOOMVERSE account. No email is sent.'
$email = Read-Host 'Email used for sign-in'
$securePassword = Read-Host 'Initial password (12-128 characters)' -AsSecureString
$pointer = [IntPtr]::Zero
$previousOutputEncoding = $OutputEncoding
try {
  if ($securePassword.Length -lt 12 -or $securePassword.Length -gt 128) {
    [Console]::Error.WriteLine('Password must have 12-128 characters.')
    exit 1
  }
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
  $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  $payload = @{ email = $email; password = $password } | ConvertTo-Json -Compress
  $OutputEncoding = [Text.UTF8Encoding]::new($false)
  $payload | & node (Join-Path $PSScriptRoot 'create-beta-user.mjs')
  exit $LASTEXITCODE
} finally {
  $OutputEncoding = $previousOutputEncoding
  if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
  $password = $null; $payload = $null
  $securePassword.Dispose()
}
