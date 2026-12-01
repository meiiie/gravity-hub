<#
.SYNOPSIS
  GravityHub Multi-Account Parallel Slot Provisioner (Windows PC).
  Spins up an isolated GravityHub + agy acp instance (Account Slot #2, #3, ...)
  so multiple Google Antigravity accounts run in parallel on one PC while sharing
  local code workspaces (e.g. E:\Sach\Test) and a single Cloudflare Named Tunnel.

.EXAMPLE
  # Create Slot 2 on port 7421 using a dedicated Windows Local User (recommended for native Windows tools):
  .\tools\add-account-slot.ps1 -Slot 2 -Mode LocalUser -Port 7421 -ProfileLabel "PC Nha · Ultra" -Subdomain "hub2.holilihu.online"

.EXAMPLE
  # Create Slot 2 on port 7421 using WSL2 Ubuntu (lightweight Linux isolation):
  .\tools\add-account-slot.ps1 -Slot 2 -Mode WSL2 -Port 7421 -ProfileLabel "PC Nha · Acc 2" -Subdomain "hub2.holilihu.online"
#>
param(
  [ValidateRange(2, 16)]
  [int]$Slot = 2,
  [ValidateSet("LocalUser", "WSL2")]
  [string]$Mode = "LocalUser",
  [int]$Port = 7421,
  [string]$ProfileLabel = "",
  [string]$AccountEmail = "",
  [string]$Subdomain = "",
  [string]$GravityHubBin = "$env:USERPROFILE\.gravity-hub\bin\gravity-hub.exe",
  [string]$WorkspaceShare = "E:\Sach\Test"
)

$ErrorActionPreference = "Stop"
if (-not $ProfileLabel) { $ProfileLabel = "PC Slot #$Slot" }
if (-not $Subdomain) { $Subdomain = "hub$Slot.holilihu.online" }
$publicUrl = "https://$Subdomain"

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host " GravityHub Multi-Account Slot Provisioner (Slot #$Slot)" -ForegroundColor Cyan
Write-Host " Mode         : $Mode"
Write-Host " Port         : 0.0.0.0:$Port"
Write-Host " ProfileLabel : $ProfileLabel"
Write-Host " Public URL   : $publicUrl"
Write-Host "============================================================" -ForegroundColor Cyan

if (-not (Test-Path $GravityHubBin)) {
  throw "gravity-hub.exe not found at $GravityHubBin. Build or copy release binary first."
}

$slotDataDir = "$env:USERPROFILE\.gravity-hub-slot$Slot"
$slotLogDir = Join-Path $slotDataDir "logs"
New-Item -ItemType Directory -Force -Path $slotDataDir, $slotLogDir | Out-Null

# Generate a strong per-slot auth token if not already present
$tokenPath = Join-Path $slotDataDir "auth.token"
if (-not (Test-Path $tokenPath)) {
  $bytes = New-Object byte[] 32
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $hexToken = ($bytes | ForEach-Object { $_.ToString("x2") }) -join ""
  [System.IO.File]::WriteAllText($tokenPath, $hexToken, (New-Object System.Text.UTF8Encoding($false)))
  icacls $tokenPath /inheritance:r /grant:r "${env:USERNAME}:(R,W)" | Out-Null
} else {
  $hexToken = (Get-Content $tokenPath).Trim()
}

if ($Mode -eq "LocalUser") {
  $winUser = "GravityAcc$Slot"
  Write-Host "`n[1/3] Windows Local User isolation ($winUser):" -ForegroundColor Yellow
  Write-Host "  Because agy.exe stores OAuth under the Windows User SID (gemini:antigravity),"
  Write-Host "  running Slot #$Slot under local user '$winUser' gives 100% parallel OAuth isolation."
  Write-Host "`n  Run in an Elevated PowerShell (Administrator) once:" -ForegroundColor Green
  Write-Host "    `$pw = Read-Host -AsSecureString 'Password for $winUser'"
  Write-Host "    New-LocalUser -Name '$winUser' -Password `$pw -FullName '$ProfileLabel' -PasswordNeverExpires"
  Write-Host "    Add-LocalGroupMember -Group 'Users' -Member '$winUser'"
  if (Test-Path $WorkspaceShare) {
    Write-Host "    icacls '$WorkspaceShare' /grant '${winUser}:(OI)(CI)M' /T"
  }
  Write-Host "`n[2/3] Sign in Google Account #$Slot once as '$winUser':" -ForegroundColor Yellow
  Write-Host "    runas /user:$winUser `"$env:LOCALAPPDATA\agy\bin\agy.exe acp --login`""

  $vbsPath = Join-Path $slotDataDir "run-slot$Slot.vbs"
  $logPath = Join-Path $slotLogDir "gravity-hub.log"
  $emailArg = if ($AccountEmail) { " --account-email `"$AccountEmail`"" } else { "" }
  $vbsBody = @"
Set sh = CreateObject("WScript.Shell")
cmd = "cmd.exe /c """"$GravityHubBin"" serve --bind 0.0.0.0:$Port --data-dir ""$slotDataDir"" --public-url ""$publicUrl"" --profile-label ""$ProfileLabel""$emailArg >> ""$logPath"" 2>&1"""
sh.Run cmd, 0, True
"@
  [System.IO.File]::WriteAllText($vbsPath, $vbsBody, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "`n  Hidden launcher created: $vbsPath" -ForegroundColor Green
  Write-Host "  Register Scheduled Task (Elevated PowerShell):" -ForegroundColor Green
  Write-Host "    schtasks /Create /TN `"GravityHub-Slot$Slot`" /TR `"wscript.exe //B //NoLogo $vbsPath`" /SC ONLOGON /RU `"$winUser`" /RL LIMITED /F"
} else {
  $wslHome = "/home/`$USER/.gravity-hub-slot$Slot"
  Write-Host "`n[1/3] WSL2 Linux isolation:" -ForegroundColor Yellow
  Write-Host "  1. Inside WSL2, install agy & sign in Account #$Slot (isolated Linux keyring/home):"
  Write-Host "     HOME=$wslHome agy acp --login"
  Write-Host "  2. Launch Linux gravity-hub binary on 0.0.0.0:$Port (reachable from Windows localhost:$Port):"
  Write-Host "     HOME=$wslHome gravity-hub serve --bind 0.0.0.0:$Port --data-dir $wslHome --public-url $publicUrl --profile-label `"$ProfileLabel`""
}

Write-Host "`n[3/3] Add ingress rule to your existing Cloudflare Named Tunnel (zero extra RAM):" -ForegroundColor Yellow
Write-Host "  Hostname : $Subdomain  ->  http://127.0.0.1:$Port"
Write-Host "  DNS      : CNAME $Subdomain -> <your-tunnel-id>.cfargotunnel.com (proxied)"
Write-Host "`nPair URL for iOS Fleet Switcher / Web Peer Node:" -ForegroundColor Cyan
Write-Host "  $publicUrl/#token=$hexToken" -ForegroundColor White
