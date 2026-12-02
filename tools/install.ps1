<#
.SYNOPSIS
    1-line installer for NekoHub on Windows (Standalone PC / Laptop #1).
.DESCRIPTION
    Downloads the latest prebuilt NekoHub binary from GitHub Releases, configures
    background auto-start, generates a unique private auth token on this machine,
    and opens NekoHub directly in your browser (already paired & ready to use).
.EXAMPLE
    irm https://raw.githubusercontent.com/meiiie/neko-hub/main/tools/install.ps1 | iex
#>
param(
    [int]$Port = 7420,
    [string]$Label = $env:COMPUTERNAME,
    [string]$Repo = "meiiie/neko-hub",
    [string]$DownloadUrl = "",
    [switch]$NoOpenBrowser
)

$ErrorActionPreference = "Stop"

$HubRoot = Join-Path $env:USERPROFILE ".gravity-hub"
$BinDir = Join-Path $HubRoot "bin"
$LogDir = Join-Path $HubRoot "logs"
$ExePath = Join-Path $BinDir "gravity-hub.exe"
$VbsPath = Join-Path $HubRoot "run-server.vbs"
$TokenPath = Join-Path $HubRoot "auth.token"

New-Item -ItemType Directory -Force -Path $BinDir, $LogDir | Out-Null

Write-Host ""
Write-Host "=== NekoHub Installer (Windows) ===" -ForegroundColor Cyan
Write-Host "Install folder : $HubRoot"
Write-Host "Computer name  : $Label"
Write-Host "Local endpoint : http://127.0.0.1:$Port"
Write-Host ""

# 1. Stop any running instance cleanly
Stop-ScheduledTask -TaskName "GravityHub-Server" -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='wscript.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like "*run-server.vbs*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Get-Process gravity-hub -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 700

# 2. Download prebuilt Windows binary from GitHub Releases
if ([string]::IsNullOrWhiteSpace($DownloadUrl)) {
    $DownloadUrl = "https://github.com/$Repo/releases/latest/download/gravity-hub-windows-x86_64.exe"
}
Write-Host "[1/4] Downloading latest NekoHub binary..." -ForegroundColor Yellow
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Invoke-WebRequest -Uri $DownloadUrl -OutFile $ExePath -UseBasicParsing
if (-not (Test-Path $ExePath) -or (Get-Item $ExePath).Length -lt 1000000) {
    throw "Download failed or binary appears truncated at $ExePath"
}
Write-Host "      Saved ($([math]::Round((Get-Item $ExePath).Length / 1MB, 1)) MB)" -ForegroundColor Green

# 3. Configure silent background auto-start
Write-Host "[2/4] Configuring background service & logon auto-start..." -ForegroundColor Yellow
$safeLabel = $Label.Replace('"', '')
$cmdLine = "`"$ExePath`" serve --bind 0.0.0.0:$Port --profile-label `"$safeLabel`""
$vbsContent = @"
Set WshShell = CreateObject("WScript.Shell")
WshShell.Run "$($cmdLine.Replace('"', '""'))", 0, False
"@
Set-Content -Path $VbsPath -Value $vbsContent -Encoding ASCII

$action = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$VbsPath`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Days 365) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName "GravityHub-Server" -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null

# 4. Best-effort LAN firewall rule + start server
Write-Host "[3/4] Starting NekoHub..." -ForegroundColor Yellow
try {
    $existingRule = Get-NetFirewallRule -DisplayName "NekoHub Server ($Port)" -ErrorAction SilentlyContinue
    if (-not $existingRule) {
        New-NetFirewallRule -DisplayName "NekoHub Server ($Port)" -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -ErrorAction Stop | Out-Null
    }
} catch {}

Start-ScheduledTask -TaskName "GravityHub-Server"

$ready = $false
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 400
    try {
        $r = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/healthz" -UseBasicParsing -TimeoutSec 2
        if ($r.StatusCode -eq 200) { $ready = $true; break }
    } catch {}
}
if (-not $ready) {
    throw "NekoHub did not respond on http://127.0.0.1:$Port/healthz — check $LogDir"
}

# 5. Print Pair URLs & open browser automatically
Write-Host "[4/4] NekoHub is LIVE!" -ForegroundColor Green
$token = (Get-Content $TokenPath -Raw).Trim()
$localUrl = "http://127.0.0.1:${Port}/#token=$token"
$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } |
    Select-Object -ExpandProperty IPAddress -Unique
$tailscaleIp = $ips | Where-Object { $_ -like "100.*" } | Select-Object -First 1
$lanIp = $ips | Where-Object { $_ -notlike "100.*" } | Select-Object -First 1

Write-Host ""
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host " NekoHub is ready on $Label!" -ForegroundColor Green
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host " This PC (Local)          : $localUrl"
if ($lanIp) {
    Write-Host " Same Wi-Fi (Phone / PC2) : http://${lanIp}:${Port}/#token=$token"
}
if ($tailscaleIp) {
    Write-Host " Tailscale (Anywhere)     : http://${tailscaleIp}:${Port}/#token=$token"
}
Write-Host ""
Write-Host " Tip: Open Settings -> Remote to scan the QR code from your phone." -ForegroundColor Yellow
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host ""

if (-not $NoOpenBrowser) {
    Start-Process $localUrl
}
