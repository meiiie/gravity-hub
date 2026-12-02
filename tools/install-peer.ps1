<#
.SYNOPSIS
    1-line installer for NekoHub on a second Windows laptop/PC (Peer Node).
.DESCRIPTION
    Downloads the latest prebuilt NekoHub binary from GitHub Releases, configures
    background auto-start bound to 0.0.0.0:7420 (accessible over Wi-Fi LAN or Tailscale),
    and prints + copies the ready-to-paste Pair URL for Laptop #1's Devices panel.
.EXAMPLE
    irm https://raw.githubusercontent.com/meiiie/neko-hub/main/tools/install-peer.ps1 | iex
#>
param(
    [int]$Port = 7420,
    [string]$Label = $env:COMPUTERNAME,
    [string]$Repo = "meiiie/neko-hub",
    [string]$DownloadUrl = ""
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
Write-Host "=== NekoHub Peer Installer (Laptop #2) ===" -ForegroundColor Cyan
Write-Host "Install folder : $HubRoot"
Write-Host "Node label     : $Label"
Write-Host "Bind address   : 0.0.0.0:$Port"
Write-Host ""

# 1. Stop any running instance cleanly
foreach ($t in @("NekoHub-Server", "GravityHub-Server")) {
    Stop-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue
}
Get-CimInstance Win32_Process -Filter "Name='wscript.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like "*run-server.vbs*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Get-Process -Name "nekohub", "gravity-hub" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 800

# 2. Download prebuilt Windows binary from GitHub Releases
if ([string]::IsNullOrWhiteSpace($DownloadUrl)) {
    $DownloadUrl = "https://github.com/$Repo/releases/latest/download/nekohub-windows-x86_64.exe"
}
Write-Host "[1/4] Downloading nekohub.exe from $DownloadUrl ..." -ForegroundColor Yellow
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Invoke-WebRequest -Uri $DownloadUrl -OutFile $ExePath -UseBasicParsing
if (-not (Test-Path $ExePath) -or (Get-Item $ExePath).Length -lt 1000000) {
    throw "Download failed or binary appears truncated at $ExePath"
}
Write-Host "      Saved ($([math]::Round((Get-Item $ExePath).Length / 1MB, 1)) MB)" -ForegroundColor Green

# 3. Write silent background launcher (.vbs) binding 0.0.0.0:$Port
Write-Host "[2/4] Configuring background service & auto-start..." -ForegroundColor Yellow
$safeLabel = $Label.Replace('"', '')
$cmdLine = "`"$ExePath`" serve --bind 0.0.0.0:$Port --profile-label `"$safeLabel`""
$vbsContent = @"
Set WshShell = CreateObject("WScript.Shell")
WshShell.Run "$($cmdLine.Replace('"', '""'))", 0, False
"@
Set-Content -Path $VbsPath -Value $vbsContent -Encoding ASCII

# Register Scheduled Task for current user (auto-start on logon)
$action = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$VbsPath`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Days 365) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName "GravityHub-Server" -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null

# 4. Try opening Windows Firewall for TCP $Port (best-effort if running as Administrator)
Write-Host "[3/4] Starting GravityHub-Server & checking firewall..." -ForegroundColor Yellow
try {
    $existingRule = Get-NetFirewallRule -DisplayName "GravityHub Server ($Port)" -ErrorAction SilentlyContinue
    if (-not $existingRule) {
        New-NetFirewallRule -DisplayName "GravityHub Server ($Port)" -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -ErrorAction Stop | Out-Null
        Write-Host "      Windows Firewall TCP/$Port opened." -ForegroundColor Green
    }
} catch {
    Write-Host "      (Note) Run PowerShell as Admin once if Laptop #1 cannot reach port $Port over LAN:" -ForegroundColor DarkYellow
    Write-Host "      New-NetFirewallRule -DisplayName 'GravityHub Server' -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow" -ForegroundColor DarkGray
}

Start-ScheduledTask -TaskName "GravityHub-Server"

# Wait for /healthz
$ready = $false
for ($i = 0; $i -lt 25; $i++) {
    Start-Sleep -Milliseconds 400
    try {
        $r = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/healthz" -UseBasicParsing -TimeoutSec 2
        if ($r.StatusCode -eq 200) { $ready = $true; break }
    } catch {}
}
if (-not $ready) {
    throw "GravityHub-Server did not respond on http://127.0.0.1:$Port/healthz"
}

# 5. Print LAN + Tailscale Pair URLs & copy best URL to clipboard
Write-Host "[4/4] Ready! Generating Pair URL..." -ForegroundColor Green
$token = (Get-Content $TokenPath -Raw).Trim()
$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } |
    Select-Object -ExpandProperty IPAddress -Unique

$tailscaleIp = $ips | Where-Object { $_ -like "100.*" } | Select-Object -First 1
$lanIp = $ips | Where-Object { $_ -notlike "100.*" } | Select-Object -First 1
$primaryIp = if ($tailscaleIp) { $tailscaleIp } elseif ($lanIp) { $lanIp } else { "127.0.0.1" }
$primaryUrl = "http://${primaryIp}:${Port}/#token=$token"

try { Set-Clipboard -Value $primaryUrl } catch {}

Write-Host ""
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host " NekoHub Peer Node is LIVE on $Label!" -ForegroundColor Green
Write-Host "=================================================================" -ForegroundColor Cyan
if ($lanIp) {
    Write-Host " Same Wi-Fi (LAN) Pair URL : http://${lanIp}:${Port}/#token=$token"
}
if ($tailscaleIp) {
    Write-Host " Tailscale (Any Wi-Fi/4G)  : http://${tailscaleIp}:${Port}/#token=$token"
}
Write-Host ""
Write-Host " Copied to clipboard -> Paste into Laptop #1 > Da may & Tai khoan > Them vao Fleet!" -ForegroundColor Yellow
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host ""
