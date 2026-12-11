[CmdletBinding()]
param(
    [ValidatePattern('^[A-Za-z]:$')]
    [string]$DockerDrive = $env:SystemDrive
)

# A failing native probe is a status to report, even if the calling shell treats it as an error.
$PSNativeCommandUseErrorActionPreference = $false

$windows = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$drive = [System.IO.DriveInfo]::new($DockerDrive)
$freeBytes = if ($drive.IsReady) { $drive.AvailableFreeSpace } else { $null }

$computer = $null
try {
    $computer = Get-CimInstance Win32_ComputerSystem -ErrorAction Stop
} catch {
    # These metrics are optional when WMI access is restricted.
    Write-Verbose 'Physical memory and virtualization status could not be read.'
}

$wsl = Get-Command 'wsl.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
$wslStatusExitCode = $null
if ($wsl) {
    & $wsl.Path --status 2>$null | Out-Null
    $wslStatusExitCode = $LASTEXITCODE
}

$dockerDesktopPaths = @(
    (Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe')
    (Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe')
)
$dockerDesktopFound = @($dockerDesktopPaths | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf }).Count -gt 0
$docker = Get-Command 'docker.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
$composeVersion = $null
$localLinuxEngine = $null
if ($docker) {
    $composeOutput = & $docker.Path compose version --short 2>$null
    if ($LASTEXITCODE -eq 0) {
        $composeVersion = ($composeOutput -join '').Trim()
    }

    # Use Docker Desktop's local Linux pipe regardless of the active Docker context.
    $engineOs = & $docker.Path --host 'npipe:////./pipe/dockerDesktopLinuxEngine' version --format '{{.Server.Os}}' 2>$null
    $localLinuxEngine = $LASTEXITCODE -eq 0 -and ($engineOs -join '').Trim() -eq 'linux'
}

[ordered]@{
    checkedAtUtc = [DateTime]::UtcNow.ToString('o')
    windows = [ordered]@{
        build = $windows.CurrentBuildNumber
        edition = $windows.EditionID
        is64Bit = [Environment]::Is64BitOperatingSystem
        logicalProcessors = [Environment]::ProcessorCount
        memoryGiB = if ($computer) { [math]::Round($computer.TotalPhysicalMemory / 1GB, 1) } else { $null }
        hypervisorPresent = if ($computer) { [bool]$computer.HypervisorPresent } else { $null }
    }
    dockerDrive = [ordered]@{
        drive = $DockerDrive
        availableGiB = if ($drive.IsReady) { [math]::Round($freeBytes / 1GB, 1) } else { $null }
        meetsSupabaseMinFreeSpace = $drive.IsReady -and $freeBytes -ge 40000000000
        meetsSupabaseRecommendedFreeSpace = $drive.IsReady -and $freeBytes -ge 80000000000
    }
    wsl = [ordered]@{
        commandFound = [bool]$wsl
        statusExitCode = $wslStatusExitCode
    }
    docker = [ordered]@{
        desktopFoundInStandardLocations = $dockerDesktopFound
        cliFound = [bool]$docker
        composeVersion = $composeVersion
        localDesktopLinuxEngineResponding = $localLinuxEngine
    }
} | ConvertTo-Json -Depth 3
