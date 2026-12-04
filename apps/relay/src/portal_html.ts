/**
 * Calm, zero-dependency NekoHub Cloud Portal & Download Hub UI served from Cloudflare Edge.
 * Features:
 * - Authentic Neko Peek SVG brand mark with Obsidian Dark & Paper Light themes
 * - Modern Web Guidance compliant Login/Register (dynamic current-password/new-password,
 *   show/hide password toggle, :autofill styling, accessible ARIA tabs & live errors)
 * - Automatic OS detection (Windows / macOS / Linux / iOS) on both public & logged-in views
 * - 1-Line Zero-Code Auto-Pair installer with live 10-minute key countdown & auto-renew
 * - Live My Computers Dashboard with inline rename/remove (no native prompt/confirm dialogs)
 */
export function renderPortalHtml(origin: string, prefillCode = '', scriptNonce = ''): string {
  const safeOrigin = origin.replace(/"/g, '&quot;');
  const safeCode = prefillCode.replace(/[^A-Za-z0-9-]/g, '').toUpperCase();
  const safeNonce = scriptNonce.replace(/[^A-Za-z0-9+/=_-]/g, '');

  return `<!doctype html>
<html lang="vi" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <meta name="color-scheme" content="dark light" />
  <meta name="theme-color" id="metaThemeColor" content="#101014" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-title" content="NekoHub" />
  <title>NekoHub — Điều khiển AI đa máy tính</title>
  <style>
    :root,
    :root[data-theme="dark"] {
      color-scheme: dark;
      accent-color: #60a5fa;
      --bg: #101014;
      --bg-glow: radial-gradient(640px 320px at 50% -110px, rgba(96,165,250,0.11), transparent 72%);
      --elev: #17171d;
      --elev2: #21212a;
      --code-bg: #0c0c10;
      --border: rgba(255,255,255,0.09);
      --border-strong: rgba(255,255,255,0.17);
      --border-focus: rgba(138,180,248,0.75);
      --ink: #f4f4f6;
      --ink-secondary: #c9c9d4;
      --muted: #9393a3;
      --green: #34d399;
      --green-bg: rgba(52,211,153,0.12);
      --green-border: rgba(52,211,153,0.28);
      --amber: #fbbf24;
      --amber-bg: rgba(251,191,36,0.12);
      --red: #f87171;
      --red-bg: rgba(248,113,113,0.11);
      --red-border: rgba(248,113,113,0.28);
      --cta: #f4f4f6;
      --cta-hover: #e4e4ec;
      --cta-ink: #101014;
      --autofill-bg: #161b26;
      --autofill-ring: rgba(96,165,250,0.55);
      --shadow-card: 0 1px 0 rgba(255,255,255,0.03) inset, 0 12px 32px rgba(0,0,0,0.28);
    }
    :root[data-theme="light"] {
      color-scheme: light;
      accent-color: #2563eb;
      --bg: #f6f6f4;
      --bg-glow: radial-gradient(640px 320px at 50% -110px, rgba(37,99,235,0.08), transparent 72%);
      --elev: #ffffff;
      --elev2: #f0f0ed;
      --code-bg: #f3f4f6;
      --border: rgba(17,24,39,0.09);
      --border-strong: rgba(17,24,39,0.18);
      --border-focus: #2563eb;
      --ink: #141418;
      --ink-secondary: #3f3f4a;
      --muted: #666675;
      --green: #059669;
      --green-bg: rgba(5,150,105,0.10);
      --green-border: rgba(5,150,105,0.28);
      --amber: #b45309;
      --amber-bg: rgba(217,119,6,0.12);
      --red: #dc2626;
      --red-bg: rgba(220,38,38,0.08);
      --red-border: rgba(220,38,38,0.24);
      --cta: #141418;
      --cta-hover: #272730;
      --cta-ink: #ffffff;
      --autofill-bg: #eef4ff;
      --autofill-ring: rgba(37,99,235,0.45);
      --shadow-card: 0 1px 2px rgba(17,24,39,0.04), 0 8px 24px rgba(17,24,39,0.05);
    }
    * { box-sizing: border-box; }
    button:focus-visible, a:focus-visible, input:focus-visible, summary:focus-visible {
      outline: 2px solid var(--border-focus);
      outline-offset: 2px;
    }
    input:user-invalid { border-color: var(--red); }
    ::selection { background: rgba(96,165,250,0.28); color: var(--ink); }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; }
    }
    html, body {
      margin: 0;
      min-height: 100dvh;
      background: var(--bg);
      background-image: var(--bg-glow);
      background-repeat: no-repeat;
      color: var(--ink);
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", system-ui, sans-serif;
      -webkit-font-smoothing: antialiased;
      line-height: 1.45;
    }
    .sr-only {
      position: absolute;
      clip-path: inset(50%);
      overflow: hidden;
      width: 1px;
      height: 1px;
      margin: -1px;
      padding: 0;
      border: 0;
      white-space: nowrap;
    }
    .wrap {
      max-width: 680px;
      margin: 0 auto;
      padding: max(18px, env(safe-area-inset-top)) 16px max(36px, env(safe-area-inset-bottom));
    }
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 18px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 650;
      font-size: 16px;
      letter-spacing: -0.02em;
    }
    .top-right {
      display: flex;
      align-items: center;
      gap: 8px;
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
    .badge-ok {
      color: var(--green);
      background: var(--green-bg);
      border-color: var(--green-border);
    }
    .badge-warn {
      color: var(--amber);
      background: var(--amber-bg);
      border-color: rgba(251,191,36,0.3);
    }
    .badge-err {
      color: var(--red);
      background: var(--red-bg);
      border-color: var(--red-border);
    }
    .icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: var(--elev);
      color: var(--muted);
      cursor: pointer;
      transition: color .15s, border-color .15s, background .15s;
    }
    .icon-btn:hover { color: var(--ink); border-color: var(--border-strong); background: var(--elev2); }
    .lang-switch {
      display: inline-flex;
      align-items: center;
      background: var(--elev);
      border: 1px solid var(--border);
      border-radius: 9px;
      padding: 2px;
      height: 34px;
    }
    .lang-switch button {
      border: 0;
      background: transparent;
      color: var(--muted);
      font-size: 11px;
      font-weight: 600;
      padding: 0 8px;
      height: 28px;
      border-radius: 6px;
      cursor: pointer;
      transition: background .15s, color .15s;
    }
    .lang-switch button[aria-pressed="true"] {
      background: var(--elev2);
      color: var(--ink);
    }
    .card {
      background: var(--elev);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 20px;
      margin-bottom: 14px;
      box-shadow: var(--shadow-card);
    }
    .card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      margin-bottom: 10px;
    }
    h1 { margin: 0 0 6px; font-size: 21px; letter-spacing: -0.028em; font-weight: 650; line-height: 1.25; }
    h2 { margin: 0 0 6px; font-size: 15.5px; font-weight: 600; letter-spacing: -0.015em; }
    p.sub { margin: 0 0 14px; color: var(--muted); font-size: 13.5px; line-height: 1.52; }
    .trust-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 16px;
    }
    .trust-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11.5px;
      color: var(--ink-secondary);
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 3px 9px;
    }
    .trust-pill svg { color: var(--green); flex-shrink: 0; }
    .tabs {
      display: inline-flex;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 3px;
      margin-bottom: 14px;
      max-width: 100%;
    }
    .tabs button {
      border: 0;
      background: transparent;
      color: var(--muted);
      padding: 7px 14px;
      border-radius: 7px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: background .15s, color .15s;
    }
    .tabs button[aria-selected="true"] {
      background: var(--elev2);
      color: var(--ink);
      font-weight: 600;
    }
    .field {
      margin-bottom: 13px;
    }
    .field-label-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 5px;
    }
    label {
      display: inline-block;
      font-size: 12.5px;
      font-weight: 500;
      color: var(--ink-secondary);
      margin: 0;
    }
    .field-hint {
      font-size: 11.5px;
      color: var(--muted);
      margin: 0;
      transition: color .15s;
    }
    .field-hint.ok-hint { color: var(--green); font-weight: 500; }
    input {
      width: 100%;
      font: inherit;
      font-size: max(1rem, 14px);
      min-height: 44px;
      background: var(--bg);
      color: var(--ink);
      border: 1px solid var(--border-strong);
      border-radius: 10px;
      padding: 10px 12px;
      outline: none;
      transition: border-color .15s, box-shadow .15s;
    }
    input:focus { border-color: var(--border-focus); }
    input[aria-invalid="true"] { border-color: var(--red); }
    input:is(:autofill, :-webkit-autofill) {
      box-shadow: inset 0 0 0 2px var(--autofill-ring), inset 0 0 0 100vmax var(--autofill-bg);
      -webkit-text-fill-color: var(--ink);
      caret-color: var(--ink);
      border-color: var(--autofill-ring);
    }
    .pw-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }
    .pw-wrap input { padding-right: 44px; }
    .pw-toggle {
      position: absolute;
      right: 4px;
      top: 50%;
      transform: translateY(-50%);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 36px;
      height: 36px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--muted);
      cursor: pointer;
    }
    .pw-toggle:hover { color: var(--ink); background: var(--elev2); }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      border: 0;
      border-radius: 10px;
      padding: 10px 16px;
      min-height: 40px;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: none;
      white-space: nowrap;
      transition: opacity .15s, border-color .15s, background .15s;
    }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-primary { background: var(--cta); color: var(--cta-ink); min-height: 44px; }
    .btn-primary:hover:not(:disabled) { background: var(--cta-hover); }
    .btn-sm { min-height: 34px; padding: 6px 12px; font-size: 12.5px; }
    .btn-ghost {
      background: var(--elev2);
      color: var(--ink);
      border: 1px solid var(--border);
      font-weight: 500;
      font-size: 12.5px;
      padding: 7px 12px;
      min-height: 34px;
    }
    .btn-ghost:hover:not(:disabled) { border-color: var(--border-strong); }
    .btn-danger {
      background: transparent;
      color: var(--muted);
      border: 1px solid var(--border);
      font-size: 12px;
      padding: 6px 10px;
      min-height: 34px;
    }
    .btn-danger:hover:not(:disabled) { color: var(--red); border-color: var(--red-border); background: var(--red-bg); }
    .btn-danger-solid {
      background: var(--red);
      color: #fff;
      font-size: 12px;
      padding: 6px 11px;
      min-height: 34px;
    }
    .btn-full { width: 100%; }
    .spinner {
      width: 15px;
      height: 15px;
      border: 2px solid currentColor;
      border-right-color: transparent;
      border-radius: 999px;
      animation: spin .65s linear infinite;
      flex-shrink: 0;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    @keyframes pulseDot {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: .45; transform: scale(.86); }
    }
    .dl-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      margin-top: 10px;
    }
    @media (max-width: 440px) { .dl-grid { grid-template-columns: 1fr; } }
    .dl-btn {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 11px 12px;
      border-radius: 11px;
      background: var(--bg);
      border: 1px solid var(--border);
      color: var(--ink);
      text-decoration: none;
      transition: border-color .15s, background .15s;
    }
    .dl-btn:hover { border-color: var(--border-strong); background: var(--elev2); }
    .dl-btn.recommended { border-color: var(--green-border); }
    .dl-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      border-radius: 8px;
      background: var(--elev);
      border: 1px solid var(--border);
      color: var(--ink-secondary);
      flex-shrink: 0;
    }
    .dl-meta { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
    .dl-title-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .dl-btn strong { font-size: 13px; font-weight: 600; }
    .dl-btn span.dl-sub { font-size: 11.5px; color: var(--muted); }
    .dl-rec-tag {
      font-size: 10px;
      font-weight: 600;
      color: var(--green);
      background: var(--green-bg);
      padding: 1px 6px;
      border-radius: 999px;
    }
    .alert {
      display: none;
      align-items: flex-start;
      gap: 8px;
      border-radius: 10px;
      padding: 10px 12px;
      font-size: 12.5px;
      line-height: 1.45;
      margin-bottom: 12px;
    }
    .alert.show { display: flex; }
    .alert-err { color: var(--red); background: var(--red-bg); border: 1px solid var(--red-border); }
    .alert-ok { color: var(--green); background: var(--green-bg); border: 1px solid var(--green-border); }
    .dev-list { display: flex; flex-direction: column; gap: 10px; }
    .dev {
      display: flex;
      flex-direction: column;
      gap: 10px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 13px 14px;
      transition: border-color .2s;
    }
    .dev.just-joined { border-color: var(--green-border); }
    .dev-main {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .dev-left { min-width: 0; flex: 1; }
    .dev-title { display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 14px; }
    .dot { width: 8px; height: 8px; border-radius: 99px; background: #6b7280; flex-shrink: 0; }
    .dot.on { background: var(--green); box-shadow: 0 0 8px rgba(52,211,153,0.55); }
    .dot.pulse { background: var(--green); animation: pulseDot 1.6s ease-in-out infinite; }
    .dev-meta { color: var(--muted); font-size: 12px; margin-top: 3px; }
    .dev-actions { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
    .dev-inline {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      border-top: 1px solid var(--border);
      padding-top: 10px;
    }
    .dev-inline input { min-height: 36px; padding: 6px 10px; font-size: 13px; flex: 1; min-width: 160px; }
    .dev-inline-msg { font-size: 12.5px; color: var(--ink-secondary); flex: 1; min-width: 160px; }
    .code-box {
      display: flex;
      align-items: center;
      gap: 8px;
      background: var(--code-bg);
      border: 1px solid var(--border-strong);
      border-radius: 11px;
      padding: 8px 10px 8px 12px;
      margin-bottom: 10px;
    }
    .code-box code {
      flex: 1;
      min-width: 0;
      overflow-x: auto;
      white-space: nowrap;
      font-family: ui-monospace, "JetBrains Mono", Consolas, monospace;
      font-size: 12.5px;
      color: var(--ink);
      padding: 4px 0;
    }
    .row { display: flex; gap: 8px; align-items: center; }
    .row input { font-family: ui-monospace, monospace; text-transform: uppercase; letter-spacing: 0.08em; }
    .wait-box {
      border: 1px dashed var(--border-strong);
      border-radius: 12px;
      padding: 14px;
      background: var(--bg);
    }
    .wait-head {
      display: flex;
      align-items: center;
      gap: 9px;
      font-size: 13.5px;
      font-weight: 600;
      margin-bottom: 10px;
    }
    .steps {
      margin: 0;
      padding-left: 18px;
      color: var(--ink-secondary);
      font-size: 12.5px;
      line-height: 1.65;
    }
    .steps li strong { color: var(--ink); }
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
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    details.subtle summary:hover { color: var(--ink); }
    .hidden { display: none !important; }
    .user-pill { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--muted); }
    @media (max-width: 540px) { #userEmail { display: none; } }
    .foot { text-align: center; color: var(--muted); font-size: 11.5px; margin-top: 18px; opacity: .82; }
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
      <div class="top-right">
        <div class="lang-switch" role="group" aria-label="Ngôn ngữ / Language">
          <button id="langVi" type="button" aria-pressed="true">VI</button>
          <button id="langEn" type="button" aria-pressed="false">EN</button>
        </div>
        <button class="icon-btn" id="btnTheme" type="button" aria-label="Chuyển giao diện sáng / tối" title="Chuyển giao diện sáng / tối">
          <svg id="iconSun" class="hidden" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
          <svg id="iconMoon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
        </button>
        <div id="userBar" class="user-pill hidden">
          <span id="userEmail"></span>
          <button class="btn btn-ghost" id="btnLogout" type="button">Đăng xuất</button>
        </div>
      </div>
    </header>

    <main id="main-content">
      <div id="liveAnnounce" class="sr-only" aria-live="polite" aria-atomic="true"></div>

      <!-- Auth View -->
      <div id="authView" class="hidden">
        <section class="card" aria-labelledby="authHeading">
          <h1 id="authHeading">Điều khiển AI trên máy tính từ mọi nơi</h1>
          <p class="sub">Dùng chung Antigravity, Claude Code, Codex, OpenCode &amp; Neko Core trên máy tính của bạn ngay từ điện thoại.</p>

          <div class="trust-row" aria-label="Điểm nổi bật">
            <span class="trust-pill">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
              Zero-Trust E2E
            </span>
            <span class="trust-pill">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
              Code &amp; AI chạy 100% cục bộ
            </span>
            <span class="trust-pill">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
              Cài 1 dòng lệnh
            </span>
          </div>

          <div class="tabs" role="tablist" aria-label="Chế độ tài khoản">
            <button id="tabLogin" type="button" role="tab" aria-selected="true" aria-controls="authForm">Đăng nhập</button>
            <button id="tabReg" type="button" role="tab" aria-selected="false" aria-controls="authForm">Tạo tài khoản</button>
          </div>

          <div id="authErr" class="alert alert-err" role="alert" aria-live="assertive"></div>

          <form id="authForm" method="POST" action="/api/relay/auth/login" novalidate>
            <div id="nameField" class="field hidden">
              <div class="field-label-row">
                <label for="displayName">Tên hiển thị</label>
                <span class="field-hint">Tùy chọn</span>
              </div>
              <input id="displayName" name="displayName" type="text" placeholder="VD: Hùng" autocomplete="name" enterkeyhint="next" />
            </div>

            <div class="field">
              <div class="field-label-row">
                <label for="email">Email</label>
              </div>
              <input id="email" name="email" type="email" required placeholder="ban@example.com" autocomplete="username" spellcheck="false" autocapitalize="none" enterkeyhint="next" />
            </div>

            <div class="field">
              <div class="field-label-row">
                <label for="password">Mật khẩu</label>
                <span id="pwHint" class="field-hint">Tối thiểu 8 ký tự</span>
              </div>
              <div class="pw-wrap">
                <input id="password" name="password" type="password" required minlength="8" autocomplete="current-password" enterkeyhint="done" aria-describedby="pwHint authErr" />
                <button id="togglePw" type="button" class="pw-toggle" aria-pressed="false" aria-label="Hiện mật khẩu" title="Hiện mật khẩu">
                  <svg id="pwEye" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>
                  <svg id="pwEyeOff" class="hidden" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>
                </button>
              </div>
            </div>

            <button class="btn btn-primary btn-full" id="authSubmit" type="submit">
              <span id="authSpinner" class="spinner hidden" aria-hidden="true"></span>
              <span id="authSubmitText">Đăng nhập</span>
            </button>
          </form>
        </section>

        <!-- Public 1-Line Auto-Install & Platform Downloads -->
        <section class="card" aria-labelledby="dlHeading">
          <div class="card-head">
            <h2 id="dlHeading" style="margin:0">Cài tự động NekoHub (1 dòng lệnh)</h2>
            <span id="pubOsBadge" class="badge">Đề xuất cho máy bạn</span>
          </div>
          <p class="sub" style="margin-bottom:10px">Tự tải phiên bản mới nhất, tự đăng ký chạy nền khi khởi động máy và mở ngay trên trình duyệt:</p>

          <div class="tabs" role="tablist" aria-label="Chọn hệ điều hành cài đặt" style="margin-bottom:10px">
            <button id="pubOsWin" type="button" role="tab" aria-selected="true" aria-controls="pubCmd">Windows (PowerShell)</button>
            <button id="pubOsUnix" type="button" role="tab" aria-selected="false" aria-controls="pubCmd">macOS / Linux</button>
          </div>

          <div class="code-box">
            <code id="pubCmd">irm ${safeOrigin}/install.ps1 | iex</code>
            <button class="btn btn-ghost" id="btnCopyPub" type="button">Chép lệnh</button>
          </div>

          <div class="dl-grid">
            <a class="dl-btn" data-os="win" href="/dl/windows">
              <span class="dl-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M3 5.5 11 4.3V11H3V5.5Zm9-1.3L21 3v8h-9V4.2ZM3 12.9h8v6.8l-8-1.1v-5.7Zm9 0h9V21l-9-1.3v-6.8Z"/></svg>
              </span>
              <span class="dl-meta">
                <span class="dl-title-row"><strong>Windows (x64)</strong><span class="dl-rec-tag hidden">Máy này</span></span>
                <span class="dl-sub" data-i18n-sub="win">nekohub.exe · Tự chạy nền</span>
              </span>
            </a>
            <a class="dl-btn" data-os="mac" href="/dl/macos">
              <span class="dl-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M16.5 12.6c0-2.1 1.7-3.1 1.8-3.2-1-1.4-2.5-1.6-3-1.7-1.3-.1-2.5.8-3.1.8-.6 0-1.6-.7-2.7-.7-1.4 0-2.7.8-3.4 2.1-1.5 2.5-.4 6.2 1 8.2.7 1 1.5 2.1 2.6 2 1 0 1.4-.7 2.7-.7s1.6.7 2.7.7c1.1 0 1.8-1 2.5-2 .8-1.1 1.1-2.2 1.1-2.3-.1 0-2.2-.9-2.2-3.2ZM14.4 6.4c.6-.7 1-1.7.9-2.7-.9 0-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.6 1 .1 1.9-.5 2.5-1.2Z"/></svg>
              </span>
              <span class="dl-meta">
                <span class="dl-title-row"><strong>macOS (M1–M4)</strong><span class="dl-rec-tag hidden">Máy này</span></span>
                <span class="dl-sub">nekohub arm64 · LaunchAgent</span>
              </span>
            </a>
            <a class="dl-btn" data-os="linux" href="/dl/linux">
              <span class="dl-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/></svg>
              </span>
              <span class="dl-meta">
                <span class="dl-title-row"><strong>Linux (x64)</strong><span class="dl-rec-tag hidden">Máy này</span></span>
                <span class="dl-sub">nekohub linux · systemd</span>
              </span>
            </a>
            <a class="dl-btn" data-os="ios" href="/dl/ios">
              <span class="dl-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/></svg>
              </span>
              <span class="dl-meta">
                <span class="dl-title-row"><strong>iPhone (App Native)</strong><span class="dl-rec-tag hidden">Máy này</span></span>
                <span class="dl-sub" data-i18n-sub="ios">Tự cài qua USB từ PC · .ipa</span>
              </span>
            </a>
          </div>
        </section>
      </div>

      <!-- Dashboard View -->
      <div id="dashView" class="hidden">
        <!-- Live Computers List (Primary Focus) -->
        <section class="card" aria-labelledby="devicesHeading">
          <div class="card-head">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <h2 id="devicesHeading" style="margin:0">Máy tính của bạn</h2>
              <span id="onlineBadge" class="badge hidden"></span>
            </div>
            <button class="btn btn-ghost" id="btnRefresh" type="button">Làm mới</button>
          </div>
          <div id="devList" class="dev-list"></div>
        </section>

        <!-- 1-Line Auto-Pair Installer (Zero 6-Char Code Needed!) -->
        <section class="card" aria-labelledby="autoPairHeading">
          <div class="card-head">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <h2 id="autoPairHeading" style="margin:0">Cài &amp; Kết nối máy tính mới</h2>
              <span id="keyCountdown" class="badge badge-ok hidden"></span>
            </div>
            <button class="btn btn-ghost" id="btnNewKey" type="button">Tạo lệnh mới</button>
          </div>
          <p class="sub" style="margin-bottom:10px">Dán đúng 1 dòng lệnh dưới đây lên máy tính — hệ thống tự tải <strong>nekohub</strong>, tự cài chạy nền cùng hệ điều hành và xuất hiện ở danh sách trên sau ~10 giây:</p>
          <div class="tabs" role="tablist" aria-label="Hệ điều hành máy tính mới" style="margin-bottom:10px">
            <button id="osWin" type="button" role="tab" aria-selected="true" aria-controls="autoPairCmd">Windows (PowerShell)</button>
            <button id="osUnix" type="button" role="tab" aria-selected="false" aria-controls="autoPairCmd">macOS / Linux</button>
          </div>
          <div class="code-box">
            <code id="autoPairCmd">Đang tạo lệnh ghép nối một lần…</code>
            <button class="btn btn-primary btn-sm" id="btnCopyAuto" type="button">Chép lệnh</button>
          </div>

          <details class="subtle" ${safeCode ? 'open' : ''}>
            <summary>Hoặc tải tệp trực tiếp / nhập mã 6 ký tự (NEKO-XXXXXX) ▾</summary>
            <div style="margin-top:12px">
              <div id="pairErr" class="alert alert-err" role="alert"></div>
              <div id="pairOk" class="alert alert-ok" role="status"></div>
              <form id="pairForm" style="margin-bottom:12px">
                <label for="pairCode" style="margin-bottom:6px">Mã ghép nối 6 ký tự</label>
                <div class="row">
                  <input id="pairCode" name="code" type="text" placeholder="NEKO-XXXXXX" value="${safeCode}" spellcheck="false" autocapitalize="characters" enterkeyhint="done" required />
                  <button class="btn btn-primary btn-sm" id="pairSubmit" type="submit" style="min-height:44px;padding:0 16px">Xác nhận mã</button>
                </div>
              </form>
              <div class="dl-grid">
                <a class="dl-btn" data-os="win" href="/dl/windows">
                  <span class="dl-meta"><strong>Tải Windows (.exe)</strong><span class="dl-sub">nekohub-windows-x86_64.exe</span></span>
                </a>
                <a class="dl-btn" data-os="mac" href="/dl/macos">
                  <span class="dl-meta"><strong>Tải macOS (M1–M4)</strong><span class="dl-sub">nekohub-macos-arm64</span></span>
                </a>
                <a class="dl-btn" data-os="linux" href="/dl/linux">
                  <span class="dl-meta"><strong>Tải Linux (x64)</strong><span class="dl-sub">nekohub-linux-x86_64</span></span>
                </a>
                <a class="dl-btn" data-os="ios" href="/dl/ios">
                  <span class="dl-meta"><strong>Tải iPhone (.ipa)</strong><span class="dl-sub">NekoHub-unsigned.ipa</span></span>
                </a>
              </div>
            </div>
          </details>
        </section>

        <!-- Native iOS App USB Installer Guide -->
        <section class="card" aria-labelledby="iosGuideHeading">
          <div class="card-head">
            <h2 id="iosGuideHeading" style="margin:0">Cài App iPhone (Native iOS)</h2>
            <a class="btn btn-ghost" href="/dl/ios">Tải .ipa</a>
          </div>
          <p class="sub" style="margin-bottom:10px">Ứng dụng iOS đầy đủ (không cần App Store, miễn phí $0, tự ký bằng Apple ID của bạn ngay từ NekoHub trên máy tính):</p>
          <ol class="steps">
            <li>Mở <strong>NekoHub</strong> trên máy tính và cắm cáp USB iPhone.</li>
            <li>Bấm <strong>Kết nối iPhone → Cài App iPhone (USB)</strong>, nhập Apple ID — NekoHub tự tải <code>NekoHub.ipa</code> mới nhất, tự ký &amp; cài thẳng lên máy (gia hạn 7 ngày bằng 1 chạm).</li>
            <li>Mở app <strong>NekoHub</strong> trên iPhone → chọn <strong>NekoHub Cloud</strong> → đăng nhập đúng email này để điều khiển tất cả máy tính của bạn.</li>
          </ol>
        </section>
      </div>
    </main>

    <footer class="foot">NekoHub · Zero-Trust Relay · Mã nguồn &amp; AI chạy 100% cục bộ trên máy bạn</footer>
  </div>

  <script${safeNonce ? ` nonce="${safeNonce}"` : ''}>
    const ORIGIN = "${safeOrigin}";
    const PUB_CMDS = {
      win: "irm " + ORIGIN + "/install.ps1 | iex",
      unix: "curl -fsSL " + ORIGIN + "/install.sh | sh",
    };

    const $ = (id) => document.getElementById(id);
    const I18N = {
      vi: {
        title: "NekoHub — Điều khiển AI đa máy tính",
        themeLabel: "Chuyển giao diện sáng / tối",
        logout: "Đăng xuất",
        authHeading: "Điều khiển AI trên máy tính từ mọi nơi",
        authSub: "Dùng chung Antigravity, Claude Code, Codex, OpenCode & Neko Core trên máy tính của bạn ngay từ điện thoại.",
        trust1: "Zero-Trust E2E",
        trust2: "Code & AI chạy 100% cục bộ",
        trust3: "Cài 1 dòng lệnh",
        tabLogin: "Đăng nhập",
        tabReg: "Tạo tài khoản",
        lblName: "Tên hiển thị",
        optHint: "Tùy chọn",
        phName: "VD: Hùng",
        lblEmail: "Email",
        phEmail: "ban@example.com",
        lblPw: "Mật khẩu",
        pwMin: "Tối thiểu 8 ký tự",
        pwStrong: (n) => "Đủ mạnh ✓ (" + n + " ký tự)",
        showPw: "Hiện mật khẩu",
        hidePw: "Ẩn mật khẩu",
        submitLogin: "Đăng nhập",
        submitReg: "Tạo tài khoản & Bắt đầu",
        dlHeading: "Cài tự động NekoHub (1 dòng lệnh)",
        dlSub: "Tự tải phiên bản mới nhất, tự đăng ký chạy nền khi khởi động máy và mở ngay trên trình duyệt:",
        dlWinSub: "nekohub.exe · Tự chạy nền",
        dlIosSub: "Tự cài qua USB từ PC · .ipa",
        recFor: (os) => "Đề xuất cho " + os,
        thisDevice: "Máy này",
        copyCmd: "Chép lệnh",
        copied: "Đã chép ✓",
        copiedAnnounce: "Đã sao chép lệnh vào bộ nhớ tạm.",
        devicesHeading: "Máy tính của bạn",
        refresh: "Làm mới",
        autoPairHeading: "Cài & Kết nối máy tính mới",
        newKey: "Tạo lệnh mới",
        autoPairSub: "Dán đúng 1 dòng lệnh dưới đây lên máy tính — hệ thống tự tải nekohub, tự cài chạy nền cùng hệ điều hành và xuất hiện ở danh sách trên sau ~10 giây:",
        manualSummary: "Hoặc tải tệp trực tiếp / nhập mã 6 ký tự (NEKO-XXXXXX) ▾",
        pairCodeLbl: "Mã ghép nối 6 ký tự",
        pairSubmit: "Xác nhận mã",
        iosHeading: "Cài App iPhone (Native iOS)",
        iosDownload: "Tải .ipa",
        iosSub: "Ứng dụng iOS đầy đủ (không cần App Store, miễn phí $0, tự ký bằng Apple ID của bạn ngay từ NekoHub trên máy tính):",
        foot: "NekoHub · Zero-Trust Relay · Mã nguồn & AI chạy 100% cục bộ trên máy bạn",
        errEmail: "Vui lòng nhập địa chỉ email hợp lệ.",
        errPw: "Mật khẩu cần tối thiểu 8 ký tự.",
        errAuth: "Không thể đăng nhập. Kiểm tra lại email và mật khẩu.",
        errNet: "Mất kết nối mạng. Vui lòng thử lại.",
        validFor: (mm, ss) => "Hiệu lực " + mm + ":" + ss,
        keyExpired: "Lệnh đã hết hạn · Bấm Tạo lệnh mới",
        onlineCount: (on, tot) => on + "/" + tot + " trực tuyến",
        online: "Trực tuyến",
        offline: "Ngoại tuyến",
        openHub: "Mở NekoHub →",
        rename: "Đổi tên",
        remove: "Gỡ",
        save: "Lưu",
        cancel: "Hủy",
        confirmRemove: "Xác nhận gỡ",
        confirmRemoveMsg: (name) => 'Gỡ "' + name + '" khỏi tài khoản này?',
        waitTitle: "Đang tự động chờ máy tính đầu tiên kết nối…",
        wait1: "Bấm Chép lệnh ở thẻ cài đặt bên dưới.",
        wait2: "Mở PowerShell (Windows) hoặc Terminal (macOS/Linux) trên máy tính và dán lệnh.",
        wait3: "Máy tính sẽ tự động xuất hiện ngay tại đây sau khoảng 10 giây — không cần nhập mã.",
      },
      en: {
        title: "NekoHub — Multi-Computer AI Control",
        themeLabel: "Toggle light / dark theme",
        logout: "Sign out",
        authHeading: "Control AI on your computers from anywhere",
        authSub: "Use Antigravity, Claude Code, Codex, OpenCode & Neko Core on your own machines directly from your phone.",
        trust1: "Zero-Trust E2E",
        trust2: "Code & AI run 100% locally",
        trust3: "1-Line auto-install",
        tabLogin: "Sign in",
        tabReg: "Create account",
        lblName: "Display name",
        optHint: "Optional",
        phName: "e.g. Alex",
        lblEmail: "Email",
        phEmail: "you@example.com",
        lblPw: "Password",
        pwMin: "At least 8 characters",
        pwStrong: (n) => "Looks good ✓ (" + n + " chars)",
        showPw: "Show password",
        hidePw: "Hide password",
        submitLogin: "Sign in",
        submitReg: "Create account & Start",
        dlHeading: "Auto-install NekoHub (1-line command)",
        dlSub: "Downloads the latest binary, registers background auto-start on boot, and opens right in your browser:",
        dlWinSub: "nekohub.exe · Background auto-start",
        dlIosSub: "Auto-install via USB from PC · .ipa",
        recFor: (os) => "Recommended for " + os,
        thisDevice: "This device",
        copyCmd: "Copy command",
        copied: "Copied ✓",
        copiedAnnounce: "Command copied to clipboard.",
        devicesHeading: "Your computers",
        refresh: "Refresh",
        autoPairHeading: "Install & Pair a new computer",
        newKey: "New command",
        autoPairSub: "Paste this single command on your computer — it installs nekohub, enables background startup, and appears above in ~10 seconds:",
        manualSummary: "Or download binary directly / enter 6-char code (NEKO-XXXXXX) ▾",
        pairCodeLbl: "6-character pairing code",
        pairSubmit: "Approve code",
        iosHeading: "Install iPhone App (Native iOS)",
        iosDownload: "Download .ipa",
        iosSub: "Full native iOS app (no App Store required, $0 free, signed directly with your Apple ID from NekoHub on PC):",
        foot: "NekoHub · Zero-Trust Relay · Source code & AI run 100% locally on your machines",
        errEmail: "Please enter a valid email address.",
        errPw: "Password must be at least 8 characters.",
        errAuth: "Sign in failed. Please check your email and password.",
        errNet: "Network error. Please try again.",
        validFor: (mm, ss) => "Valid " + mm + ":" + ss,
        keyExpired: "Expired · Click New command",
        onlineCount: (on, tot) => on + "/" + tot + " online",
        online: "Online",
        offline: "Offline",
        openHub: "Open NekoHub →",
        rename: "Rename",
        remove: "Remove",
        save: "Save",
        cancel: "Cancel",
        confirmRemove: "Confirm remove",
        confirmRemoveMsg: (name) => 'Remove "' + name + '" from this account?',
        waitTitle: "Waiting for your first computer to connect…",
        wait1: "Click Copy command in the installer card below.",
        wait2: "Open PowerShell (Windows) or Terminal (macOS/Linux) on your computer and paste it.",
        wait3: "Your computer will appear here automatically in ~10 seconds — no code needed.",
      },
    };
    let lang = "vi";
    const t = () => I18N[lang] || I18N.vi;
    let authMode = "login";
    let osMode = "win";
    let pubOsMode = "win";
    let setupCmds = { win: "", unix: "" };
    let setupKeyExpiresAt = 0;
    let countdownTimer = null;
    let pollTimer = null;
    let knownDeviceIds = new Set();
    let activeEditId = null;
    let activeConfirmDeleteId = null;

    function announce(msg) {
      const el = $("liveAnnounce");
      if (el) el.textContent = msg;
    }

    function detectPlatform() {
      const plat = ((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "").toLowerCase();
      const ua = (navigator.userAgent || "").toLowerCase();
      if (/iphone|ipad|ipod/.test(ua) || (plat === "macintel" && navigator.maxTouchPoints > 1)) return "ios";
      if (plat.includes("mac") || ua.includes("mac os")) return "mac";
      if (plat.includes("linux") || ua.includes("linux")) return "linux";
      return "win";
    }

    const detectedPlatform = detectPlatform();
    const defaultShellMode = detectedPlatform === "mac" || detectedPlatform === "linux" ? "unix" : "win";
    osMode = defaultShellMode;
    pubOsMode = defaultShellMode;

    document.querySelectorAll(".dl-btn[data-os]").forEach((el) => {
      if (el.dataset.os === detectedPlatform) {
        el.classList.add("recommended");
        const tag = el.querySelector(".dl-rec-tag");
        if (tag) tag.classList.remove("hidden");
      }
    });
    const osNameMap = { win: "Windows", mac: "macOS", linux: "Linux", ios: "iPhone" };
    if ($("pubOsBadge")) {
      $("pubOsBadge").textContent = "Đề xuất cho " + (osNameMap[detectedPlatform] || "máy bạn");
    }

    function applyTheme(theme) {
      document.documentElement.setAttribute("data-theme", theme);
      const isDark = theme === "dark";
      $("iconSun").classList.toggle("hidden", !isDark);
      $("iconMoon").classList.toggle("hidden", isDark);
      $("metaThemeColor").setAttribute("content", isDark ? "#101014" : "#f6f6f4");
      try { localStorage.setItem("nekohub_portal_theme", theme); } catch {}
    }
    (() => {
      let saved = "dark";
      try { saved = localStorage.getItem("nekohub_portal_theme") || "dark"; } catch {}
      applyTheme(saved === "light" ? "light" : "dark");
    })();
    $("btnTheme").addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme");
      applyTheme(cur === "dark" ? "light" : "dark");
    });

    function showAlert(el, msg) {
      el.textContent = msg || "";
      el.classList.toggle("show", Boolean(msg));
    }

    function setTabState(activeBtn, inactiveBtn) {
      activeBtn.setAttribute("aria-selected", "true");
      inactiveBtn.setAttribute("aria-selected", "false");
    }

    function applyLang(nextLang) {
      lang = nextLang === "en" ? "en" : "vi";
      const s = t();
      document.documentElement.lang = lang;
      document.title = s.title;
      $("langVi").setAttribute("aria-pressed", String(lang === "vi"));
      $("langEn").setAttribute("aria-pressed", String(lang === "en"));
      $("btnTheme").setAttribute("aria-label", s.themeLabel);
      $("btnTheme").setAttribute("title", s.themeLabel);
      $("btnLogout").textContent = s.logout;
      $("authHeading").textContent = s.authHeading;
      const authSub = document.querySelector("#authView section.card p.sub");
      if (authSub) authSub.textContent = s.authSub;
      const pills = document.querySelectorAll(".trust-pill");
      const pillTexts = [s.trust1, s.trust2, s.trust3];
      pills.forEach((p, idx) => {
        const svg = p.querySelector("svg");
        p.textContent = "";
        if (svg) p.appendChild(svg);
        p.appendChild(document.createTextNode(" " + (pillTexts[idx] || "")));
      });
      $("tabLogin").textContent = s.tabLogin;
      $("tabReg").textContent = s.tabReg;
      const nameLbl = document.querySelector('label[for="displayName"]');
      if (nameLbl) nameLbl.textContent = s.lblName;
      const optHint = document.querySelector("#nameField .field-hint");
      if (optHint) optHint.textContent = s.optHint;
      $("displayName").placeholder = s.phName;
      const emailLbl = document.querySelector('label[for="email"]');
      if (emailLbl) emailLbl.textContent = s.lblEmail;
      $("email").placeholder = s.phEmail;
      const pwLbl = document.querySelector('label[for="password"]');
      if (pwLbl) pwLbl.textContent = s.lblPw;
      $("authSubmitText").textContent = authMode === "register" ? s.submitReg : s.submitLogin;
      $("dlHeading").textContent = s.dlHeading;
      const dlSub = document.querySelector('section[aria-labelledby="dlHeading"] p.sub');
      if (dlSub) dlSub.textContent = s.dlSub;
      if ($("pubOsBadge")) $("pubOsBadge").textContent = s.recFor(osNameMap[detectedPlatform] || (lang === "en" ? "your device" : "máy bạn"));
      document.querySelectorAll(".dl-rec-tag").forEach((el) => { el.textContent = s.thisDevice; });
      const winSubEl = document.querySelector('[data-i18n-sub="win"]');
      if (winSubEl) winSubEl.textContent = s.dlWinSub;
      const iosSubEl = document.querySelector('[data-i18n-sub="ios"]');
      if (iosSubEl) iosSubEl.textContent = s.dlIosSub;
      $("btnCopyPub").textContent = s.copyCmd;
      $("devicesHeading").textContent = s.devicesHeading;
      $("btnRefresh").textContent = s.refresh;
      $("autoPairHeading").textContent = s.autoPairHeading;
      $("btnNewKey").textContent = s.newKey;
      const apSub = document.querySelector('section[aria-labelledby="autoPairHeading"] p.sub');
      if (apSub) apSub.textContent = s.autoPairSub;
      $("btnCopyAuto").textContent = s.copyCmd;
      const sumEl = document.querySelector("details.subtle summary");
      if (sumEl) sumEl.textContent = s.manualSummary;
      const pairLbl = document.querySelector('label[for="pairCode"]');
      if (pairLbl) pairLbl.textContent = s.pairCodeLbl;
      $("pairSubmit").textContent = s.pairSubmit;
      $("iosGuideHeading").textContent = s.iosHeading;
      const iosDl = document.querySelector('section[aria-labelledby="iosGuideHeading"] a.btn');
      if (iosDl) iosDl.textContent = s.iosDownload;
      const iosSub = document.querySelector('section[aria-labelledby="iosGuideHeading"] p.sub');
      if (iosSub) iosSub.textContent = s.iosSub;
      const footEl = document.querySelector("footer.foot");
      if (footEl) footEl.textContent = s.foot;
      updatePwHint();
      updateCountdownBadge();
      try { localStorage.setItem("nekohub_portal_lang", lang); } catch {}
    }

    $("langVi").addEventListener("click", () => { applyLang("vi"); if (!$("dashView").classList.contains("hidden")) loadDevices(false); });
    $("langEn").addEventListener("click", () => { applyLang("en"); if (!$("dashView").classList.contains("hidden")) loadDevices(false); });

    function updatePwHint() {
      const len = $("password").value.length;
      const hint = $("pwHint");
      const s = t();
      if (authMode === "register" && len >= 8) {
        hint.textContent = s.pwStrong(len);
        hint.classList.add("ok-hint");
      } else {
        hint.textContent = s.pwMin;
        hint.classList.remove("ok-hint");
      }
    }

    function setAuthMode(mode) {
      authMode = mode;
      const isReg = mode === "register";
      const s = t();
      setTabState(isReg ? $("tabReg") : $("tabLogin"), isReg ? $("tabLogin") : $("tabReg"));
      $("nameField").classList.toggle("hidden", !isReg);
      $("authSubmitText").textContent = isReg ? s.submitReg : s.submitLogin;
      $("authForm").setAttribute("action", isReg ? "/api/relay/auth/register" : "/api/relay/auth/login");
      $("password").setAttribute("autocomplete", isReg ? "new-password" : "current-password");
      showAlert($("authErr"), "");
      $("email").removeAttribute("aria-invalid");
      $("password").removeAttribute("aria-invalid");
      updatePwHint();
    }

    $("tabLogin").addEventListener("click", () => setAuthMode("login"));
    $("tabReg").addEventListener("click", () => setAuthMode("register"));

    $("togglePw").addEventListener("click", () => {
      const pw = $("password");
      const showing = pw.type === "text";
      pw.type = showing ? "password" : "text";
      $("togglePw").setAttribute("aria-pressed", String(!showing));
      const label = showing ? t().showPw : t().hidePw;
      $("togglePw").setAttribute("aria-label", label);
      $("togglePw").setAttribute("title", label);
      $("pwEye").classList.toggle("hidden", !showing);
      $("pwEyeOff").classList.toggle("hidden", showing);
      pw.focus();
    });

    $("email").addEventListener("input", () => {
      $("email").removeAttribute("aria-invalid");
      showAlert($("authErr"), "");
    });
    $("password").addEventListener("input", () => {
      $("password").removeAttribute("aria-invalid");
      showAlert($("authErr"), "");
      updatePwHint();
    });

    function setPubOsMode(mode) {
      pubOsMode = mode;
      setTabState(mode === "win" ? $("pubOsWin") : $("pubOsUnix"), mode === "win" ? $("pubOsUnix") : $("pubOsWin"));
      $("pubCmd").textContent = PUB_CMDS[mode];
    }
    $("pubOsWin").addEventListener("click", () => setPubOsMode("win"));
    $("pubOsUnix").addEventListener("click", () => setPubOsMode("unix"));
    setPubOsMode(pubOsMode);

    async function copyWithFeedback(text, btn, defaultLabel) {
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      btn.textContent = t().copied;
      announce(t().copiedAnnounce);
      setTimeout(() => { btn.textContent = t().copyCmd; }, 1600);
    }

    $("btnCopyPub").addEventListener("click", () => {
      copyWithFeedback($("pubCmd").textContent, $("btnCopyPub"), t().copyCmd);
    });

    function renderSetupCmd() {
      $("autoPairCmd").textContent = osMode === "win" ? setupCmds.win : setupCmds.unix;
    }
    function setDashOsMode(mode) {
      osMode = mode;
      setTabState(mode === "win" ? $("osWin") : $("osUnix"), mode === "win" ? $("osUnix") : $("osWin"));
      renderSetupCmd();
    }
    $("osWin").addEventListener("click", () => setDashOsMode("win"));
    $("osUnix").addEventListener("click", () => setDashOsMode("unix"));
    setDashOsMode(osMode);

    function updateCountdownBadge() {
      const el = $("keyCountdown");
      if (!setupKeyExpiresAt) {
        el.classList.add("hidden");
        return;
      }
      const leftSec = Math.max(0, Math.floor((setupKeyExpiresAt - Date.now()) / 1000));
      el.classList.remove("hidden", "badge-ok", "badge-warn", "badge-err");
      if (leftSec === 0) {
        el.textContent = t().keyExpired;
        el.classList.add("badge-err");
        return;
      }
      const mm = String(Math.floor(leftSec / 60)).padStart(2, "0");
      const ss = String(leftSec % 60).padStart(2, "0");
      el.textContent = t().validFor(mm, ss);
      el.classList.add(leftSec <= 120 ? "badge-warn" : "badge-ok");
    }

    async function mintSetupKey() {
      $("btnNewKey").disabled = true;
      $("autoPairCmd").textContent = "Đang tạo lệnh một lần…";
      try {
        const res = await fetch("/api/relay/setup-key", { method: "POST" });
        if (!res.ok) {
          $("autoPairCmd").textContent = "Không tạo được lệnh — bấm Tạo lệnh mới.";
          return;
        }
        const data = await res.json();
        setupCmds.win = data.windowsCmd;
        setupCmds.unix = data.unixCmd;
        const rawExp = data.expiresAt;
        setupKeyExpiresAt = typeof rawExp === "number" && Number.isFinite(rawExp)
          ? rawExp
          : (typeof rawExp === "string" && Number.isFinite(Date.parse(rawExp)) ? Date.parse(rawExp) : Date.now() + 10 * 60 * 1000);
        renderSetupCmd();
        updateCountdownBadge();
        if (countdownTimer) clearInterval(countdownTimer);
        countdownTimer = setInterval(updateCountdownBadge, 1000);
      } finally {
        $("btnNewKey").disabled = false;
      }
    }

    $("btnNewKey").addEventListener("click", mintSetupKey);
    $("btnCopyAuto").addEventListener("click", () => {
      copyWithFeedback($("autoPairCmd").textContent, $("btnCopyAuto"), t().copyCmd);
    });

    $("authForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      showAlert($("authErr"), "");
      const emailEl = $("email");
      const pwEl = $("password");
      const email = emailEl.value.trim();
      const pw = pwEl.value;

      if (!email || !emailEl.checkValidity()) {
        emailEl.setAttribute("aria-invalid", "true");
        showAlert($("authErr"), t().errEmail);
        emailEl.focus();
        return;
      }
      if (pw.length < 8) {
        pwEl.setAttribute("aria-invalid", "true");
        showAlert($("authErr"), t().errPw);
        pwEl.focus();
        return;
      }

      $("authSubmit").disabled = true;
      $("authSpinner").classList.remove("hidden");
      try {
        const endpoint = authMode === "register" ? "/api/relay/auth/register" : "/api/relay/auth/login";
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            email,
            displayName: $("displayName").value.trim(),
            password: pw,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showAlert($("authErr"), data.error || t().errAuth);
          pwEl.focus();
          return;
        }
        pwEl.value = "";
        await boot();
      } catch {
        showAlert($("authErr"), t().errNet);
      } finally {
        $("authSubmit").disabled = false;
        $("authSpinner").classList.add("hidden");
      }
    });

    $("btnLogout").addEventListener("click", async () => {
      await fetch("/api/relay/auth/logout", { method: "POST" });
      knownDeviceIds = new Set();
      await boot();
    });

    $("pairForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      showAlert($("pairErr"), "");
      showAlert($("pairOk"), "");
      const code = $("pairCode").value.trim().toUpperCase();
      if (!code) { $("pairCode").focus(); return; }
      $("pairSubmit").disabled = true;
      try {
        const res = await fetch("/api/relay/device-codes/approve", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ code }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showAlert($("pairErr"), data.error || "Xác nhận mã thất bại.");
          return;
        }
        $("pairCode").value = "";
        showAlert($("pairOk"), "Đã ghép nối " + (data.device?.name || "máy tính") + "! Đang chờ máy trực tuyến…");
        await loadDevices(true);
        setTimeout(() => loadDevices(false), 2500);
      } finally {
        $("pairSubmit").disabled = false;
      }
    });

    $("btnRefresh").addEventListener("click", () => loadDevices(true));

    async function loadDevices(manual = false) {
      if (manual) $("btnRefresh").disabled = true;
      try {
        const res = await fetch("/api/relay/devices");
        if (!res.ok) return;
        const data = await res.json();
        const devices = Array.isArray(data.devices) ? data.devices : [];
        const onlineCount = devices.filter((d) => d.online).length;
        const badge = $("onlineBadge");
        const s = t();
        if (devices.length > 0) {
          badge.textContent = s.onlineCount(onlineCount, devices.length);
          badge.classList.remove("hidden", "badge-ok");
          if (onlineCount > 0) badge.classList.add("badge-ok");
        } else {
          badge.classList.add("hidden");
        }

        const list = $("devList");
        if (!manual && (activeEditId || activeConfirmDeleteId)) return;

        if (devices.length === 0) {
          knownDeviceIds = new Set();
          list.innerHTML =
            '<div class="wait-box">' +
              '<div class="wait-head"><span class="dot pulse" aria-hidden="true"></span><span>' + s.waitTitle + '</span></div>' +
              '<ol class="steps">' +
                '<li>' + s.wait1 + '</li>' +
                '<li>' + s.wait2 + '</li>' +
                '<li>' + s.wait3 + '</li>' +
              '</ol>' +
            '</div>';
          return;
        }

        const nextIds = new Set(devices.map((d) => d.id));
        const hadPrev = knownDeviceIds.size > 0;
        list.innerHTML = "";

        for (const d of devices) {
          const isNew = hadPrev && !knownDeviceIds.has(d.id);
          const div = document.createElement("div");
          div.className = "dev" + (isNew ? " just-joined" : "");

          const mainRow = document.createElement("div");
          mainRow.className = "dev-main";

          const left = document.createElement("div");
          left.className = "dev-left";

          const title = document.createElement("div");
          title.className = "dev-title";
          const dot = document.createElement("span");
          dot.className = "dot " + (d.online ? "on" : "");
          dot.setAttribute("aria-hidden", "true");
          const nameSpan = document.createElement("span");
          nameSpan.textContent = d.name;
          title.append(dot, nameSpan);

          const meta = document.createElement("div");
          meta.className = "dev-meta";
          meta.textContent = (d.online ? s.online : s.offline) + " · " + d.os + " (" + d.arch + ") · v" + d.version;
          left.append(title, meta);

          const actions = document.createElement("div");
          actions.className = "dev-actions";

          if (d.online) {
            const openLink = document.createElement("a");
            openLink.className = "btn btn-primary btn-sm";
            openLink.href = "/d/" + encodeURIComponent(d.id) + "/";
            openLink.textContent = s.openHub;
            actions.appendChild(openLink);
          }

          const renameBtn = document.createElement("button");
          renameBtn.type = "button";
          renameBtn.className = "btn btn-ghost";
          renameBtn.textContent = s.rename;
          renameBtn.addEventListener("click", () => {
            activeConfirmDeleteId = null;
            activeEditId = activeEditId === d.id ? null : d.id;
            loadDevices(true);
          });
          actions.appendChild(renameBtn);

          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "btn btn-danger";
          delBtn.textContent = s.remove;
          delBtn.addEventListener("click", () => {
            activeEditId = null;
            activeConfirmDeleteId = activeConfirmDeleteId === d.id ? null : d.id;
            loadDevices(true);
          });
          actions.appendChild(delBtn);

          mainRow.append(left, actions);
          div.appendChild(mainRow);

          if (activeEditId === d.id) {
            const form = document.createElement("form");
            form.className = "dev-inline";
            const inp = document.createElement("input");
            inp.type = "text";
            inp.value = d.name;
            inp.maxLength = 60;
            inp.setAttribute("aria-label", "Tên mới cho máy tính " + d.name);
            inp.required = true;
            const saveBtn = document.createElement("button");
            saveBtn.type = "submit";
            saveBtn.className = "btn btn-primary btn-sm";
            saveBtn.textContent = s.save;
            const cancelBtn = document.createElement("button");
            cancelBtn.type = "button";
            cancelBtn.className = "btn btn-ghost";
            cancelBtn.textContent = s.cancel;
            cancelBtn.addEventListener("click", () => {
              activeEditId = null;
              loadDevices(true);
            });
            inp.addEventListener("keydown", (ev) => {
              if (ev.key === "Escape") {
                activeEditId = null;
                loadDevices(true);
              }
            });
            form.addEventListener("submit", async (ev) => {
              ev.preventDefault();
              const next = inp.value.trim();
              if (!next || next === d.name) {
                activeEditId = null;
                loadDevices(true);
                return;
              }
              saveBtn.disabled = true;
              const r = await fetch("/api/relay/devices/" + encodeURIComponent(d.id), {
                method: "PATCH",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ name: next }),
              });
              if (r.ok) {
                activeEditId = null;
                announce("Đã đổi tên máy tính thành " + next);
                await loadDevices(true);
              } else {
                saveBtn.disabled = false;
              }
            });
            form.append(inp, saveBtn, cancelBtn);
            div.appendChild(form);
            setTimeout(() => inp.focus(), 0);
          }

          if (activeConfirmDeleteId === d.id) {
            const box = document.createElement("div");
            box.className = "dev-inline";
            const msg = document.createElement("span");
            msg.className = "dev-inline-msg";
            msg.textContent = s.confirmRemoveMsg(d.name);
            const confirmBtn = document.createElement("button");
            confirmBtn.type = "button";
            confirmBtn.className = "btn btn-danger-solid";
            confirmBtn.textContent = s.confirmRemove;
            confirmBtn.addEventListener("click", async () => {
              confirmBtn.disabled = true;
              await fetch("/api/relay/devices/" + encodeURIComponent(d.id), { method: "DELETE" });
              activeConfirmDeleteId = null;
              await loadDevices(true);
            });
            const cancelBtn = document.createElement("button");
            cancelBtn.type = "button";
            cancelBtn.className = "btn btn-ghost";
            cancelBtn.textContent = s.cancel;
            cancelBtn.addEventListener("click", () => {
              activeConfirmDeleteId = null;
              loadDevices(true);
            });
            box.append(msg, confirmBtn, cancelBtn);
            div.appendChild(box);
          }

          list.appendChild(div);
        }
        knownDeviceIds = nextIds;
      } finally {
        if (manual) $("btnRefresh").disabled = false;
      }
    }

    function startAutoPoll() {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(() => {
        if (document.visibilityState === "visible" && !$("dashView").classList.contains("hidden")) {
          loadDevices(false);
        }
      }, 3500);
    }

    async function boot() {
      const res = await fetch("/api/relay/session");
      const data = res.ok ? await res.json().catch(() => ({ authenticated: false })) : { authenticated: false };
      if (!data.authenticated || !data.user) {
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
        $("userBar").classList.add("hidden");
        $("dashView").classList.add("hidden");
        $("authView").classList.remove("hidden");
        return;
      }
      $("userEmail").textContent = data.user.displayName + " (" + data.user.email + ")";
      $("userBar").classList.remove("hidden");
      $("authView").classList.add("hidden");
      $("dashView").classList.remove("hidden");
      await Promise.all([loadDevices(true), mintSetupKey()]);
      startAutoPoll();
    }

    (() => {
      let savedLang = "";
      try { savedLang = localStorage.getItem("nekohub_portal_lang") || ""; } catch {}
      if (!savedLang) {
        savedLang = (navigator.language || "vi").toLowerCase().startsWith("en") ? "en" : "vi";
      }
      applyLang(savedLang);
    })();

    boot();
  </script>
</body>
</html>`;
}
