<#
.SYNOPSIS
  Launch GravityHub ready for mobile remote control (Wi-Fi LAN + optional Cloudflare HTTPS tunnel).
.EXAMPLE
  .\start-mobile-remote.ps1                 # Bind 0.0.0.0:7420 (LAN + localhost)
  .\start-mobile-remote.ps1 -Tunnel         # Also start Cloudflare HTTPS Quick Tunnel for 4G/5G + full PWA install
#>
param(
  [int]$Port = 7420,
  [switch]$Tunnel
)

$ErrorActionPreference = 'Stop'
$env:PATH = "$env:LOCALAPPDATA\agy\bin;$env:USERPROFILE\.cargo\bin;$env:PATH"
$Bin = Join-Path $PSScriptRoot "target\release\gravity-hub.exe"
if (-not (Test-Path $Bin)) {
  Write-Error "Không tìm thấy $Bin. Hãy chạy: cargo build --release -p gravity-server"
}

$PublicUrl = $null
$TunnelProc = $null
$TunnelLog = Join-Path $env:TEMP "gravityhub-cloudflared.log"

if ($Tunnel) {
  if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
    Write-Error "Chưa cài cloudflared. Cài nhanh qua: winget install Cloudflare.cloudflared"
  }
  Remove-Item $TunnelLog -ErrorAction SilentlyContinue
  Write-Host "Đang khởi tạo Cloudflare HTTPS Tunnel..." -ForegroundColor Cyan
  $TunnelProc = Start-Process -FilePath "cloudflared" `
    -ArgumentList @("tunnel", "--url", "http://127.0.0.1:$Port", "--no-autoupdate") `
    -RedirectStandardError $TunnelLog -PassThru -WindowStyle Hidden

  $deadline = (Get-Date).AddSeconds(25)
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 400
    if (Test-Path $TunnelLog) {
      $content = Get-Content $TunnelLog -Raw -ErrorAction SilentlyContinue
      if ($content -match 'https://[a-z0-9-]+\.trycloudflare\.com') {
        $PublicUrl = $Matches[0]
        break
      }
    }
  }
  if ($PublicUrl) {
    Write-Host "HTTPS Tunnel sẵn sàng: $PublicUrl" -ForegroundColor Green
  } else {
    Write-Warning "Không lấy được link trycloudflare trong 25s; tiếp tục chạy LAN nội bộ."
  }
}

try {
  $argsList = @("serve", "--bind", "0.0.0.0:$Port")
  if ($PublicUrl) {
    $argsList += @("--public-url", $PublicUrl)
  }
  & $Bin @argsList
} finally {
  if ($TunnelProc -and -not $TunnelProc.HasExited) {
    Stop-Process -Id $TunnelProc.Id -Force -ErrorAction SilentlyContinue
  }
}
