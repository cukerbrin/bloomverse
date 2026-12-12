param(
    [switch]$Test,
    [string]$SharedDirectory = (Join-Path (Split-Path $PSScriptRoot -Parent) 'shared')
)

$ErrorActionPreference = 'Stop'
$framework = Join-Path $env:windir 'Microsoft.NET/Framework64/v4.0.30319'
$compiler = Join-Path $framework 'csc.exe'
if (-not (Test-Path -LiteralPath $compiler)) {
    throw 'The x64 .NET Framework 4.8 runtime compiler is required.'
}

$output = Join-Path $PSScriptRoot '.build'
New-Item -ItemType Directory -Force $output | Out-Null
$assemblyNames = @(
    'WPF/WindowsBase.dll'
    'WPF/PresentationCore.dll'
    'WPF/PresentationFramework.dll'
    'WPF/UIAutomationTypes.dll'
    'System.Xaml.dll'
    'System.Drawing.dll'
    'System.Windows.Forms.dll'
    'System.Web.Extensions.dll'
    'System.Net.Http.dll'
    'System.Security.dll'
)
$references = $assemblyNames | ForEach-Object { '/reference:' + (Join-Path $framework $_) }
$subsystem = if ($Test) { 'exe' } else { 'winexe' }
$executableName = if ($Test) { 'BloomverseWidget.Tests.exe' } else { 'BloomverseWidget.exe' }
$executable = Join-Path $output $executableName
$sources = @((Join-Path $PSScriptRoot 'Widget.cs'), (Join-Path $PSScriptRoot 'Link.cs'), (Join-Path $PSScriptRoot 'LinkWindow.cs'), (Join-Path $PSScriptRoot 'SelfTest.cs'))
$manifest = Join-Path $PSScriptRoot 'Widget.manifest'
& $compiler /nologo /warn:4 /warnaserror+ "/target:$subsystem" "/out:$executable" "/win32manifest:$manifest" @references @sources
if ($LASTEXITCODE -ne 0) { throw "Widget compilation failed ($LASTEXITCODE)." }
if ($Test) {
    $catalog = (Resolve-Path -LiteralPath $SharedDirectory).Path
    $log = Join-Path $output ('test-' + [Guid]::NewGuid().ToString('N'))
    $start = @{
        FilePath = $executable
        ArgumentList = @('--self-test', ('"' + $catalog.TrimEnd('\') + '"'))
        RedirectStandardOutput = "$log.out"
        RedirectStandardError = "$log.err"
        WindowStyle = 'Hidden'
        PassThru = $true
        Wait = $true
    }
    try {
        $process = Start-Process @start
        Get-Content -LiteralPath "$log.out", "$log.err"
        if ($process.ExitCode -ne 0) { throw "Widget self-test failed ($($process.ExitCode))." }
    } finally {
        Remove-Item -LiteralPath "$log.out", "$log.err" -ErrorAction SilentlyContinue
    }
} else {
    Write-Output $executable
}
