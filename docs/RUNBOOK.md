# GravityHub Operations Runbook

## 1. Local Launch (PC + Same Wi-Fi)

```powershell
# Start bound to localhost only (safest default)
E:\Sach\Test\GravityHub\target\release\gravity-hub.exe serve --bind 127.0.0.1:7420
```

On startup, GravityHub prints:
- `HTTP/WS Endpoint`: `http://127.0.0.1:7420`
- `Pair URL`: `http://127.0.0.1:7420/#token=<64-hex>`
- `Token File`: `%USERPROFILE%\.gravity-hub\auth.token`

## 2. Access from Your Phone Anywhere (Recommended: Cloudflare Tunnel + Zero Trust)

Never port-forward port `7420` directly on your router. Use **Cloudflare Tunnel** (keeps GravityHub bound strictly to `127.0.0.1:7420` with zero inbound firewall ports):

### Quick test tunnel (temporary URL)

```powershell
# Terminal 1: run GravityHub on loopback
E:\Sach\Test\GravityHub\target\release\gravity-hub.exe serve --bind 127.0.0.1:7420

# Terminal 2: create temporary HTTPS tunnel
cloudflared tunnel --url http://127.0.0.1:7420
```

Open the printed `https://<random>.trycloudflare.com/#token=<your-token>` on your phone.

### Production permanent setup (Custom domain + Cloudflare Access)

1. Create a named tunnel: `cloudflared tunnel create gravity-hub`
2. Route your domain: `cloudflared tunnel route dns gravity-hub hub.yourdomain.com`
3. Point ingress to `http://127.0.0.1:7420` (Cloudflare Tunnel natively proxies WebSockets `/ws`).
4. In Cloudflare Zero Trust Dashboard, add an **Access Application** for `hub.yourdomain.com` allowing only your email (OTP / Google SSO).
5. On iOS Safari / Android Chrome, open `https://hub.yourdomain.com/#token=<token>` once, then tap **Add to Home Screen** to install as a full-screen PWA.

### Alternative: Tailscale

```powershell
gravity-hub.exe serve --bind 127.0.0.1:7420
tailscale serve --bg http://127.0.0.1:7420
```

## 3. Rotating the Pairing Token

Delete `%USERPROFILE%\.gravity-hub\auth.token` (or set `GRAVITY_HUB_TOKEN` to a new 64-char hex secret) and restart `gravity-hub`. All existing browser cookies are immediately invalidated.

## 4. Troubleshooting

| Symptom | Cause & Fix |
| --- | --- |
| `agy binary not found; running in Vault read-only mode` | Install Antigravity CLI (`irm https://antigravity.google/cli/install.ps1 \| iex`) or pass `--agy-bin C:\Path\To\agy.exe`. |
| Phone stuck on `Reconnecting...` | Verify `gravity-hub` is running and your tunnel (`cloudflared` / Tailscale) supports WebSocket upgrades on `/ws`. |
| `401 unauthorized` on API calls | Re-open using the `Pair URL` (`/#token=...`) or paste the token from `%USERPROFILE%\.gravity-hub\auth.token`. |
| Sidebar missing a new Antigravity App conversation | Click the refresh icon in the sidebar header (`POST /api/sync`) to force an immediate Vault + ACP `session/list` sync. |
