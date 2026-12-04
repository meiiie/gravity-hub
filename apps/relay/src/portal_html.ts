/**
 * Calm, zero-dependency NekoHub Cloud Portal & Download Hub UI served from Cloudflare Edge.
 * Features:
 * - Authentic Neko Peek SVG brand mark on Obsidian Dark canvas
 * - Public direct download buttons (Windows .exe, macOS Apple Silicon, Linux x64)
 * - 1-Line Zero-Code Auto-Pair installer for signed-in users (auto-mints 10-min one-time key)
 * - Live My Computers Dashboard with 1-click "Mở NekoHub →" + collapsible manual 6-char code
 */
export function renderPortalHtml(origin: string, prefillCode = '', scriptNonce = ''): string {
  const safeOrigin = origin.replace(/"/g, '&quot;');
  const safeCode = prefillCode.replace(/[^A-Za-z0-9-]/g, '').toUpperCase();
  const safeNonce = scriptNonce.replace(/[^A-Za-z0-9+/=_-]/g, '');

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <meta name="color-scheme" content="dark" />
  <meta name="theme-color" content="#111114" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-title" content="NekoHub" />
  <title>NekoHub — Điều khiển AI đa máy tính</title>
  <style>
    :root {
      color-scheme: dark;
      accent-color: #3b82f6;
      --bg: #111114;
      --elev: #18181d;
      --elev2: #1f1f26;
      --border: rgba(255,255,255,0.09);
      --border-strong: rgba(255,255,255,0.16);
      --ink: #f4f4f6;
      --muted: #9898a6;
      --green: #34d399;
      --red: #f87171;
      --cta: #f4f4f6;
      --cta-ink: #111114;
    }
    * { box-sizing: border-box; }
    button:focus-visible, a:focus-visible, input:focus-visible, summary:focus-visible {
      outline: 2px solid #8ab4f8;
      outline-offset: 2px;
    }
    input:user-invalid { border-color: var(--red); }
    ::selection { background: rgba(138,180,248,0.28); color: var(--ink); }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; }
    }
    html, body {
      margin: 0;
      min-height: 100dvh;
      background: var(--bg);
      color: var(--ink);
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", system-ui, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .wrap {
      max-width: 680px;
      margin: 0 auto;
      padding: max(20px, env(safe-area-inset-top)) 16px max(36px, env(safe-area-inset-bottom));
    }
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 20px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 600;
      font-size: 16px;
      letter-spacing: -0.02em;
    }
    .badge {
      font-size: 11px;
      font-weight: 500;
      color: var(--muted);
      border: 1px solid var(--border);
      background: var(--elev);
      padding: 2px 8px;
      border-radius: 999px;
      white-space: nowrap;
    }
    .card {
      background: var(--elev);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 20px;
      margin-bottom: 14px;
    }
    h1 { margin: 0 0 6px; font-size: 20px; letter-spacing: -0.025em; font-weight: 600; }
    h2 { margin: 0 0 8px; font-size: 15px; font-weight: 600; letter-spacing: -0.015em; }
    p.sub { margin: 0 0 14px; color: var(--muted); font-size: 13.5px; line-height: 1.5; }
    .tabs {
      display: inline-flex;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 3px;
      margin-bottom: 14px;
    }
    .tabs button {
      border: 0;
      background: transparent;
      color: var(--muted);
      padding: 6px 13px;
      border-radius: 7px;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
    }
    .tabs button.active { background: var(--elev2); color: var(--ink); }
    label { display: block; font-size: 12px; color: var(--muted); margin: 0 0 6px; }
    input {
      width: 100%;
      background: var(--bg);
      color: var(--ink);
      border: 1px solid var(--border-strong);
      border-radius: 10px;
      padding: 10px 12px;
      font-size: 14px;
      outline: none;
      margin-bottom: 12px;
    }
    input:focus { border-color: rgba(255,255,255,0.45); }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      border: 0;
      border-radius: 10px;
      padding: 10px 16px;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: none;
      white-space: nowrap;
      transition: opacity .15s, border-color .15s;
    }
    .btn-primary { background: var(--cta); color: var(--cta-ink); }
    .btn-primary:hover { opacity: .92; }
    .btn-ghost {
      background: var(--elev2);
      color: var(--ink);
      border: 1px solid var(--border);
      font-weight: 500;
      font-size: 12.5px;
      padding: 7px 12px;
    }
    .btn-ghost:hover { border-color: var(--border-strong); }
    .btn-danger {
      background: transparent;
      color: var(--muted);
      border: 1px solid var(--border);
      font-size: 12px;
      padding: 7px 10px;
    }
    .btn-danger:hover { color: var(--red); border-color: rgba(248,113,113,0.4); }
    .btn-full { width: 100%; }
    .dl-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      margin-top: 10px;
    }
    @media (max-width: 420px) { .dl-grid { grid-template-columns: 1fr; } }
    .dl-btn {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      padding: 10px 12px;
      border-radius: 11px;
      background: var(--bg);
      border: 1px solid var(--border);
      color: var(--ink);
      text-decoration: none;
      transition: border-color .15s;
    }
    .dl-btn:hover { border-color: var(--border-strong); }
    .dl-btn strong { font-size: 13px; font-weight: 600; }
    .dl-btn span { font-size: 11.5px; color: var(--muted); }
    .err {
      color: var(--red);
      background: rgba(248,113,113,0.1);
      border: 1px solid rgba(248,113,113,0.25);
      border-radius: 10px;
      padding: 9px 12px;
      font-size: 12.5px;
      margin-bottom: 12px;
      display: none;
    }
    .ok {
      color: var(--green);
      background: rgba(52,211,153,0.1);
      border: 1px solid rgba(52,211,153,0.25);
      border-radius: 10px;
      padding: 9px 12px;
      font-size: 12.5px;
      margin-bottom: 12px;
      display: none;
    }
    .dev-list { display: flex; flex-direction: column; gap: 10px; }
    .dev {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 13px 14px;
    }
    .dev-left { min-width: 0; flex: 1; }
    .dev-title { display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 14px; }
    .dot { width: 8px; height: 8px; border-radius: 99px; background: #52525b; flex-shrink: 0; }
    .dot.on { background: var(--green); box-shadow: 0 0 8px rgba(52,211,153,0.55); }
    .dev-meta { color: var(--muted); font-size: 12px; margin-top: 3px; }
    .dev-actions { display: flex; align-items: center; gap: 8px; }
    .code-box {
      display: flex;
      align-items: center;
      gap: 8px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 9px 11px;
      margin-bottom: 10px;
    }
    .code-box code {
      flex: 1;
      min-width: 0;
      overflow-x: auto;
      white-space: nowrap;
      font-family: ui-monospace, "JetBrains Mono", Consolas, monospace;
      font-size: 12px;
      color: #d4d4dc;
    }
    .row { display: flex; gap: 8px; align-items: center; }
    .row input { margin-bottom: 0; font-family: ui-monospace, monospace; text-transform: uppercase; letter-spacing: 0.08em; }
    details.subtle {
      margin-top: 10px;
      border-top: 1px solid var(--border);
      padding-top: 10px;
    }
    details.subtle summary {
      cursor: pointer;
      color: var(--muted);
      font-size: 12.5px;
      list-style: none;
    }
    details.subtle summary:hover { color: var(--ink); }
    .hidden { display: none !important; }
    .user-pill { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--muted); }
    @media (max-width: 540px) { #userEmail { display: none; } }
    .empty { text-align: center; padding: 20px 12px; color: var(--muted); font-size: 13px; }
    .foot { text-align: center; color: var(--muted); font-size: 11.5px; margin-top: 18px; opacity: .75; }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="top">
      <div class="brand">
        <svg width="28" height="28" viewBox="0 0 256 256" fill="none" aria-hidden="true">
          <path fill="#666363" d="M28 148C20 104 43 70 82 57c38-13 91-10 125 16 28 22 37 60 25 94-14 42-53 62-105 61-54-1-91-30-99-80Z"/>
          <path fill="#F5F0E6" d="M61 133c-7-22-6-53 1-77 5-18 18-25 34-15 21-11 49-14 76-8 10-18 28-18 37 1 10 21 12 52 4 78-8 26-36 42-72 43-36 1-70-7-80-22Z"/>
          <path fill="#858080" d="M31 136c31 23 72 38 117 41 33 2 61-7 84-29 3 24-7 47-29 62-23 16-59 22-100 16-43-6-71-31-77-63-2-10 0-19 5-27Z"/>
          <ellipse cx="111" cy="103" rx="10" ry="15" fill="#2A2928"/>
          <ellipse cx="157" cy="100" rx="10" ry="15" fill="#2A2928"/>
        </svg>
        <span>NekoHub</span>
        <span class="badge">Cloud</span>
      </div>
      <div id="userBar" class="user-pill hidden">
        <span id="userEmail"></span>
        <button class="btn btn-ghost" id="btnLogout" type="button">Đăng xuất</button>
      </div>
    </header>

    <main id="main-content">
    <!-- Auth View -->
    <div id="authView" class="hidden">
      <div class="card">
        <h1>Điều khiển AI trên máy tính từ mọi nơi</h1>
        <p class="sub">Dùng chung Antigravity, Claude Code, Codex, OpenCode &amp; Neko Core trên máy tính của bạn từ điện thoại. Code và tài khoản AI nằm 100% trên máy bạn.</p>
        <div class="tabs">
          <button id="tabLogin" class="active" type="button">Đăng nhập</button>
          <button id="tabReg" type="button">Tạo tài khoản</button>
        </div>
        <div id="authErr" class="err" role="alert" aria-live="assertive"></div>
        <form id="authForm">
          <div id="nameField" class="hidden">
            <label for="displayName">Tên hiển thị</label>
            <input id="displayName" type="text" placeholder="VD: Hùng" autocomplete="name" />
          </div>
          <label for="email">Email</label>
          <input id="email" type="email" required placeholder="ban@example.com" autocomplete="email" />
          <label for="password">Mật khẩu (tối thiểu 8 ký tự)</label>
          <input id="password" type="password" required minlength="8" autocomplete="current-password" />
          <button class="btn btn-primary btn-full" id="authSubmit" type="submit">Đăng nhập</button>
        </form>
      </div>

      <!-- Public Download Card (Available without sign-in for local/self-hosted users too!) -->
      <div class="card">
        <h2>Tải NekoHub cho máy tính của bạn</h2>
        <p class="sub" style="margin-bottom:10px">Cài 1 dòng lệnh (khuyên dùng) hoặc tải trực tiếp tệp thực thi:</p>
        <div class="code-box">
          <code id="pubCmdWin">irm ${safeOrigin}/install.ps1 | iex</code>
          <button class="btn btn-ghost" data-copy="pubCmdWin" type="button">Chép (Windows)</button>
        </div>
        <div class="dl-grid">
          <a class="dl-btn" href="/dl/windows"><strong>Windows (x64)</strong><span>nekohub.exe</span></a>
          <a class="dl-btn" href="/dl/macos"><strong>macOS (M1–M4)</strong><span>nekohub arm64</span></a>
          <a class="dl-btn" href="/dl/linux"><strong>Linux (x64)</strong><span>nekohub linux</span></a>
          <a class="dl-btn" href="/dl/ios"><strong>iPhone (App Native)</strong><span>Tự cài qua USB từ PC · .ipa</span></a>
        </div>
      </div>
    </div>

    <!-- Dashboard View -->
    <div id="dashView" class="hidden">
      <!-- Live Computers List (Primary Focus) -->
      <div class="card">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
          <h2 style="margin:0">Máy tính của bạn</h2>
          <button class="btn btn-ghost" id="btnRefresh" type="button">Làm mới</button>
        </div>
        <div id="devList" class="dev-list"></div>
      </div>

      <!-- 1-Line Auto-Pair Installer (Zero 6-Char Code Needed!) -->
      <div class="card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
          <h2 style="margin:0">Cài &amp; Kết nối máy tính mới (1 dòng lệnh)</h2>
          <button class="btn btn-ghost" id="btnNewKey" type="button">Tạo lệnh mới</button>
        </div>
        <p class="sub" style="margin-bottom:10px">Dán 1 lệnh dưới đây lên máy tính của bạn — hệ thống tự tải <strong>nekohub</strong>, tự kết nối vào tài khoản này và xuất hiện ở danh sách trên sau 10 giây:</p>
        <div class="tabs" style="margin-bottom:10px">
          <button id="osWin" class="active" type="button">Windows (PowerShell)</button>
          <button id="osUnix" type="button">macOS / Linux</button>
        </div>
        <div class="code-box">
          <code id="autoPairCmd">Đang tạo lệnh ghép nối một lần…</code>
          <button class="btn btn-primary" id="btnCopyAuto" type="button" style="padding:7px 12px;font-size:12.5px">Chép lệnh</button>
        </div>

        <details class="subtle" ${safeCode ? 'open' : ''}>
          <summary>Hoặc tải tệp trực tiếp / nhập mã 6 ký tự (NEKO-XXXXXX) ▾</summary>
          <div style="margin-top:12px">
            <div id="pairErr" class="err"></div>
            <div id="pairOk" class="ok"></div>
            <form id="pairForm" class="row" style="margin-bottom:12px">
              <input id="pairCode" type="text" placeholder="NEKO-XXXXXX" value="${safeCode}" required />
              <button class="btn btn-primary" type="submit">Xác nhận mã</button>
            </form>
            <div class="dl-grid">
              <a class="dl-btn" href="/dl/windows"><strong>Tải Windows (.exe)</strong><span>nekohub-windows-x86_64.exe</span></a>
              <a class="dl-btn" href="/dl/macos"><strong>Tải macOS (M1–M4)</strong><span>nekohub-macos-arm64</span></a>
              <a class="dl-btn" href="/dl/linux"><strong>Tải Linux (x64)</strong><span>nekohub-linux-x86_64</span></a>
              <a class="dl-btn" href="/dl/ios"><strong>Tải iPhone (.ipa)</strong><span>NekoHub-unsigned.ipa</span></a>
            </div>
          </div>
        </details>
      </div>

      <!-- Native iOS App USB Installer Guide -->
      <div class="card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
          <h2 style="margin:0">Cài App iPhone (Native iOS)</h2>
          <a class="btn btn-ghost" href="/dl/ios" style="font-size:12px;padding:6px 10px">Tải .ipa</a>
        </div>
        <p class="sub" style="margin-bottom:10px">Ứng dụng iOS đầy đủ (không cần App Store, miễn phí $0, tự ký bằng Apple ID của bạn ngay từ NekoHub trên máy tính):</p>
        <ol style="margin:0;padding-left:18px;color:var(--ink);font-size:13px;line-height:1.65">
          <li>Mở <strong>NekoHub</strong> trên máy tính và cắm cáp USB iPhone.</li>
          <li>Bấm <strong>Kết nối iPhone → Cài App iPhone (USB)</strong>, nhập Apple ID — NekoHub tự tải <code>NekoHub.ipa</code> mới nhất, tự ký &amp; cài thẳng lên máy (gia hạn 7 ngày bằng 1 chạm).</li>
          <li>Mở app <strong>NekoHub</strong> trên iPhone → chọn <strong>NekoHub Cloud</strong> → đăng nhập đúng email này để điều khiển tất cả máy tính của bạn.</li>
        </ol>
      </div>
    </div>

    </main>

    <footer class="foot">NekoHub · Zero-Trust Relay · Mã nguồn &amp; AI chạy 100% cục bộ trên máy bạn</footer>
  </div>

  <script${safeNonce ? ` nonce="${safeNonce}"` : ''}>
    let authMode = "login";
    let osMode = "win";
    let setupCmds = { win: "", unix: "" };
    const $ = (id) => document.getElementById(id);

    function showErr(el, msg) { el.textContent = msg; el.style.display = msg ? "block" : "none"; }

    $("tabLogin").onclick = () => {
      authMode = "login";
      $("tabLogin").classList.add("active");
      $("tabReg").classList.remove("active");
      $("nameField").classList.add("hidden");
      $("authSubmit").textContent = "Đăng nhập";
      showErr($("authErr"), "");
    };
    $("tabReg").onclick = () => {
      authMode = "register";
      $("tabReg").classList.add("active");
      $("tabLogin").classList.remove("active");
      $("nameField").classList.remove("hidden");
      $("authSubmit").textContent = "Tạo tài khoản & Bắt đầu";
      showErr($("authErr"), "");
    };

    function renderSetupCmd() {
      $("autoPairCmd").textContent = osMode === "win" ? setupCmds.win : setupCmds.unix;
    }
    $("osWin").onclick = () => {
      osMode = "win";
      $("osWin").classList.add("active");
      $("osUnix").classList.remove("active");
      renderSetupCmd();
    };
    $("osUnix").onclick = () => {
      osMode = "unix";
      $("osUnix").classList.add("active");
      $("osWin").classList.remove("active");
      renderSetupCmd();
    };

    async function mintSetupKey() {
      $("autoPairCmd").textContent = "Đang tạo lệnh một lần…";
      const res = await fetch("/api/relay/setup-key", { method: "POST" });
      if (!res.ok) return;
      const data = await res.json();
      setupCmds.win = data.windowsCmd;
      setupCmds.unix = data.unixCmd;
      renderSetupCmd();
    }

    $("btnNewKey").onclick = mintSetupKey;
    $("btnCopyAuto").onclick = () => {
      const text = $("autoPairCmd").textContent;
      navigator.clipboard?.writeText(text);
      const old = $("btnCopyAuto").textContent;
      $("btnCopyAuto").textContent = "Đã chép ✓";
      setTimeout(() => ($("btnCopyAuto").textContent = old), 1500);
    };

    $("authForm").onsubmit = async (e) => {
      e.preventDefault();
      showErr($("authErr"), "");
      const endpoint = authMode === "register" ? "/api/relay/auth/register" : "/api/relay/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: $("email").value,
          displayName: $("displayName").value,
          password: $("password").value,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showErr($("authErr"), data.error || "Không thể đăng nhập.");
        return;
      }
      await boot();
    };

    $("btnLogout").onclick = async () => {
      await fetch("/api/relay/auth/logout", { method: "POST" });
      await boot();
    };

    $("pairForm").onsubmit = async (e) => {
      e.preventDefault();
      showErr($("pairErr"), "");
      showErr($("pairOk"), "");
      const code = $("pairCode").value.trim().toUpperCase();
      if (!code) return;
      const res = await fetch("/api/relay/device-codes/approve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showErr($("pairErr"), data.error || "Xác nhận mã thất bại.");
        return;
      }
      $("pairCode").value = "";
      showErr($("pairOk"), "Đã ghép nối " + (data.device?.name || "máy tính") + "! Đang chờ máy online…");
      await loadDevices();
      setTimeout(loadDevices, 2500);
    };

    $("btnRefresh").onclick = loadDevices;

    document.querySelectorAll("[data-copy]").forEach((btn) => {
      btn.onclick = () => {
        const text = $(btn.dataset.copy).textContent;
        navigator.clipboard?.writeText(text);
        const old = btn.textContent;
        btn.textContent = "Đã chép ✓";
        setTimeout(() => (btn.textContent = old), 1400);
      };
    });

    async function loadDevices() {
      const res = await fetch("/api/relay/devices");
      if (!res.ok) return;
      const data = await res.json();
      const list = $("devList");
      if (!data.devices || data.devices.length === 0) {
        list.innerHTML = '<div class="empty">Chưa có máy tính nào. Chép 1 dòng lệnh bên dưới dán vào máy tính của bạn để tự kết nối.</div>';
        return;
      }
      list.innerHTML = "";
      for (const d of data.devices) {
        const div = document.createElement("div");
        div.className = "dev";
        const statusText = d.online ? "Trực tuyến" : "Ngoại tuyến";
        div.innerHTML =
          '<div class="dev-left">' +
            '<div class="dev-title"><span class="dot ' + (d.online ? "on" : "") + '"></span><span></span></div>' +
            '<div class="dev-meta"></div>' +
          '</div>' +
          '<div class="dev-actions"></div>';
        div.querySelector(".dev-title span:last-child").textContent = d.name;
        div.querySelector(".dev-meta").textContent = statusText + " · " + d.os + " (" + d.arch + ") · v" + d.version;
        const actions = div.querySelector(".dev-actions");
        if (d.online) {
          const a = document.createElement("a");
          a.className = "btn btn-primary";
          a.href = "/d/" + encodeURIComponent(d.id) + "/";
          a.textContent = "Mở NekoHub →";
          actions.appendChild(a);
        }
        const rename = document.createElement("button");
        rename.type = "button";
        rename.className = "btn btn-ghost";
        rename.textContent = "Đổi tên";
        rename.onclick = async () => {
          const next = prompt("Đặt tên mới cho máy tính:", d.name);
          if (!next || !next.trim() || next.trim() === d.name) return;
          const r = await fetch("/api/relay/devices/" + encodeURIComponent(d.id), {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: next.trim() }),
          });
          if (r.ok) await loadDevices();
        };
        actions.appendChild(rename);
        const del = document.createElement("button");
        del.type = "button";
        del.className = "btn btn-danger";
        del.textContent = "Gỡ";
        del.onclick = async () => {
          if (!confirm("Gỡ máy " + d.name + " khỏi tài khoản?")) return;
          await fetch("/api/relay/devices/" + encodeURIComponent(d.id), { method: "DELETE" });
          await loadDevices();
        };
        actions.appendChild(del);
        list.appendChild(div);
      }
    }

    let pollTimer = null;

    function startAutoPoll() {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(() => {
        if (document.visibilityState === "visible" && !$("dashView").classList.contains("hidden")) {
          loadDevices();
        }
      }, 3500);
    }

    async function boot() {
      const res = await fetch("/api/relay/session");
      const data = res.ok ? await res.json().catch(() => ({ authenticated: false })) : { authenticated: false };
      if (!data.authenticated || !data.user) {
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        $("userBar").classList.add("hidden");
        $("dashView").classList.add("hidden");
        $("authView").classList.remove("hidden");
        return;
      }
      $("userEmail").textContent = data.user.displayName + " (" + data.user.email + ")";
      $("userBar").classList.remove("hidden");
      $("authView").classList.add("hidden");
      $("dashView").classList.remove("hidden");
      await Promise.all([loadDevices(), mintSetupKey()]);
      startAutoPoll();
    }

    boot();
  </script>
</body>
</html>`;
}
