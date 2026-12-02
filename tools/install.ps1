<#
.SYNOPSIS
    1-line installer for NekoHub on Windows (`nekohub.exe`).
.DESCRIPTION
    Downloads the latest prebuilt `nekohub.exe` from GitHub Releases, adds it to
    your User PATH, optionally pairs directly to NekoHub Cloud Relay with a
    one-time setup key, configures background auto-start, and opens NekoHub.
.EXAMPLE
    irm https://nekohub.holilihu.online/install.ps1 | iex
#>
param(
    [int]$Port = 7420,
    [string]$Label = $env:COMPUTERNAME,
    [string]$Repo = "meiiie/neko-hub",
    [string]$DownloadUrl = "",
    [string]$RelayUrl = "https://nekohub.holilihu.online",
    [string]$SetupKey = "",
    [switch]$NoOpenBrowser
)

$ErrorActionPreference = "Stop"

$HubRoot = Join-Path $env:USERPROFILE ".gravity-hub"
$BinDir = Join-Path $HubRoot "bin"
$LogDir = Join-Path $HubRoot "logs"
$ExePath = Join-Path $BinDir "nekohub.exe"
$VbsPath = Join-Path $HubRoot "run-server.vbs"
$TokenPath = Join-Path $HubRoot "auth.token"

New-Item -ItemType Directory -Force -Path $BinDir, $LogDir | Out-Null

Write-Host ""
Write-Host "=== NekoHub Installer (Windows) ===" -ForegroundColor Cyan
Write-Host "Install folder : $BinDir"
Write-Host "Computer name  : $Label"
Write-Host "Local endpoint : http://127.0.0.1:$Port"
Write-Host ""

# 1. Stop any previous NekoHub / legacy GravityHub instance cleanly
foreach ($t in @("NekoHub-Server", "GravityHub-Server")) {
    Stop-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue
}
Get-CimInstance Win32_Process -Filter "Name='wscript.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like "*run-server.vbs*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Get-Process -Name "nekohub", "gravity-hub" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 800

# 2. Download prebuilt nekohub.exe from GitHub Releases
if ([string]::IsNullOrWhiteSpace($DownloadUrl)) {
    $DownloadUrl = "https://github.com/$Repo/releases/latest/download/nekohub-windows-x86_64.exe"
}
Write-Host "[1/4] Downloading latest nekohub.exe..." -ForegroundColor Yellow
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Invoke-WebRequest -Uri $DownloadUrl -OutFile $ExePath -UseBasicParsing
if (-not (Test-Path $ExePath) -or (Get-Item $ExePath).Length -lt 1000000) {
    throw "Download failed or binary appears truncated at $ExePath"
}
Write-Host "      Saved ($([math]::Round((Get-Item $ExePath).Length / 1MB, 1)) MB)" -ForegroundColor Green

# Add $BinDir to User PATH so `nekohub` works in any terminal
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
if ($userPath -notlike "*$BinDir*") {
    $newPath = if ([string]::IsNullOrWhiteSpace($userPath)) { $BinDir } else { "$userPath;$BinDir" }
    [Environment]::SetEnvironmentVariable("Path", $newPath, "User")
    $env:Path = "$env:Path;$BinDir"
}

# 3. Optional zero-code Cloud Relay auto-pairing when invoked with a one-time SetupKey
if (-not [string]::IsNullOrWhiteSpace($SetupKey)) {
    Write-Host "[2/4] Connecting this computer to NekoHub Cloud ($RelayUrl)..." -ForegroundColor Yellow
    & $ExePath connect --key $SetupKey --relay $RelayUrl --name $Label
    if ($LASTEXITCODE -ne 0) {
        throw "Cloud Relay setup key pairing failed. Request a fresh command from $RelayUrl."
    }
} else {
    Write-Host "[2/4] Configuring background service & logon auto-start..." -ForegroundColor Yellow
}

# 4. Write silent background launcher (.vbs) and register Scheduled Task
$safeLabel = $Label.Replace('"', '')
$logFile = Join-Path $LogDir "nekohub.log"
$cmdLine = "cmd.exe /c `"`"`"$ExePath`" serve --bind 0.0.0.0:$Port --profile-label `"$safeLabel`" >> `"$logFile`" 2>&1`"`""
$vbsContent = @"
Set sh = CreateObject("WScript.Shell")
sh.Run "$($cmdLine.Replace('"', '""'))", 0, True
"@
Set-Content -Path $VbsPath -Value $vbsContent -Encoding ASCII

$action = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$VbsPath`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Days 365) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName "NekoHub-Server" -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Unregister-ScheduledTask -TaskName "GravityHub-Server" -Confirm:$false -ErrorAction SilentlyContinue

Write-Host "[3/4] Starting NekoHub-Server..." -ForegroundColor Yellow
try {
    $existingRule = Get-NetFirewallRule -DisplayName "NekoHub Server ($Port)" -ErrorAction SilentlyContinue
    if (-not $existingRule) {
        New-NetFirewallRule -DisplayName "NekoHub Server ($Port)" -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -ErrorAction Stop | Out-Null
    }
} catch {}

Start-ScheduledTask -TaskName "NekoHub-Server"

$ready = $false
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 400
    try {
        $r = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/healthz" -UseBasicParsing -TimeoutSec 2
        if ($r.StatusCode -eq 200) { $ready = $true; break }
    } catch {}
}
if (-not $ready) {
    throw "NekoHub did not respond on http://127.0.0.1:$Port/healthz — check $logFile"
}

Write-Host "[4/4] NekoHub is LIVE!" -ForegroundColor Green
$token = (Get-Content $TokenPath -Raw).Trim()
$localUrl = "http://127.0.0.1:${Port}/#token=$token"

Write-Host ""
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host " NekoHub is LIVE on $Label!" -ForegroundColor Green
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host " Local URL   : $localUrl"
if (-not [string]::IsNullOrWhiteSpace($SetupKey)) {
    Write-Host " Cloud URL   : $RelayUrl (online now — open from phone/4G!)" -ForegroundColor Green
} else {
    Write-Host " Cloud Relay : Run `nekohub login` anytime for 4G/phone access" -ForegroundColor Yellow
}
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host ""

if (-not $NoOpenBrowser -and [string]::IsNullOrWhiteSpace($SetupKey)) {
    Start-Process $localUrl
}
