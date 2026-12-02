/**
 * Calm, zero-dependency NekoHub Cloud Portal UI served directly from Cloudflare Edge.
 * Features:
 * - Authentic Neko Peek SVG brand mark on Obsidian Dark canvas
 * - Sign In / Create Account (10s onboarding, zero OAuth keys required)
 * - Live My Computers Dashboard (Real-time Online/Offline status + 1-click Open NekoHub)
 * - 6-char Device Code Approval (/pair?code=NEKO-XXXXXX) + 1-line Windows/macOS/Linux installers
 */
export function renderPortalHtml(origin: string, prefillCode = ''): string {
  const safeOrigin = origin.replace(/"/g, '&quot;');
  const safeCode = prefillCode.replace(/[^A-Za-z0-9-]/g, '').toUpperCase();

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <meta name="theme-color" content="#111114" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-title" content="NekoHub" />
  <title>NekoHub Cloud — Điều khiển AI đa máy tính</title>
  <style>
    :root {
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
    h2 { margin: 0 0 12px; font-size: 14.5px; font-weight: 600; }
    p.sub { margin: 0 0 16px; color: var(--muted); font-size: 13.5px; line-height: 1.5; }
    .tabs {
      display: inline-flex;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 3px;
      margin-bottom: 16px;
    }
    .tabs button {
      border: 0;
      background: transparent;
      color: var(--muted);
      padding: 6px 14px;
      border-radius: 7px;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
    }
    .tabs button.active {
      background: var(--elev2);
      color: var(--ink);
    }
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
      transition: opacity .15s, background .15s;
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
    .dev-title {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 600;
      font-size: 14px;
    }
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
    .hidden { display: none !important; }
    .user-pill { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--muted); }
    .user-pill button { white-space: nowrap; }
    @media (max-width: 540px) { #userEmail { display: none; } }
    .empty { text-align: center; padding: 24px 12px; color: var(--muted); font-size: 13px; }
    .foot { text-align: center; color: var(--muted); font-size: 11.5px; margin-top: 18px; opacity: .75; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="top">
      <div class="brand">
        <svg width="28" height="28" viewBox="0 0 256 256" fill="none" aria-hidden="true">
          <path fill="#666363" d="M28 148C20 104 43 70 82 57c38-13 91-10 125 16 28 22 37 60 25 94-14 42-53 62-105 61-54-1-91-30-99-80Z"/>
          <path fill="#F5F0E6" d="M61 133c-7-22-6-53 1-77 5-18 18-25 34-15 21-11 49-14 76-8 10-18 28-18 37 1 10 21 12 52 4 78-8 26-36 42-72 43-36 1-70-7-80-22Z"/>
          <path fill="#858080" d="M31 136c31 23 72 38 117 41 33 2 61-7 84-29 3 24-7 47-29 62-23 16-59 22-100 16-43-6-71-31-77-63-2-10 0-19 5-27Z"/>
          <ellipse cx="111" cy="103" rx="10" ry="15" fill="#2A2928"/>
          <ellipse cx="157" cy="100" rx="10" ry="15" fill="#2A2928"/>
        </svg>
        <span>NekoHub</span>
        <span class="badge">Cloud Relay</span>
      </div>
      <div id="userBar" class="user-pill hidden">
        <span id="userEmail"></span>
        <button class="btn btn-ghost" id="btnLogout">Đăng xuất</button>
      </div>
    </div>

    <!-- Auth View -->
    <div id="authView" class="card hidden">
      <h1>Điều khiển AI trên máy tính từ mọi nơi</h1>
      <p class="sub">Code, lịch sử và tài khoản AI nằm 100% trên máy tính của bạn. Đăng nhập để kết nối điện thoại mà không cần cấu hình Tunnel hay mở cổng mạng.</p>
      <div class="tabs">
        <button id="tabLogin" class="active" type="button">Đăng nhập</button>
        <button id="tabReg" type="button">Tạo tài khoản</button>
      </div>
      <div id="authErr" class="err"></div>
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

    <!-- Dashboard View -->
    <div id="dashView" class="hidden">
      <!-- Approve Device Code Card -->
      <div class="card" id="pairCard">
        <h2>Ghép nối máy tính bằng mã 6 ký tự</h2>
        <p class="sub" style="margin-bottom:12px">Chạy <code style="color:#f4f4f6">gravity-hub login --relay ${safeOrigin}</code> trên PC rồi nhập mã hiện ra vào đây:</p>
        <div id="pairErr" class="err"></div>
        <div id="pairOk" class="ok"></div>
        <form id="pairForm" class="row">
          <input id="pairCode" type="text" placeholder="NEKO-XXXXXX" value="${safeCode}" required />
          <button class="btn btn-primary" type="submit" style="white-space:nowrap">Xác nhận</button>
        </form>
      </div>

      <!-- Devices List -->
      <div class="card">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
          <h2 style="margin:0">Máy tính của bạn</h2>
          <button class="btn btn-ghost" id="btnRefresh" type="button">Làm mới</button>
        </div>
        <div id="devList" class="dev-list"></div>
      </div>

      <!-- 1-Line Install Helper -->
      <div class="card">
        <h2>Cài đặt nhanh trên máy mới (Windows / macOS / Linux)</h2>
        <p class="sub" style="margin-bottom:10px">Sau khi cài xong, chạy lệnh ghép nối để máy tự xuất hiện ở danh sách trên:</p>
        <label>Windows (PowerShell)</label>
        <div class="code-box">
          <code id="cmdWin">irm https://raw.githubusercontent.com/meiiie/neko-hub/main/tools/install.ps1 | iex</code>
          <button class="btn btn-ghost" data-copy="cmdWin" type="button">Chép</button>
        </div>
        <label>macOS / Linux (Terminal)</label>
        <div class="code-box">
          <code id="cmdUnix">curl -fsSL https://raw.githubusercontent.com/meiiie/neko-hub/main/tools/install.sh | sh</code>
          <button class="btn btn-ghost" data-copy="cmdUnix" type="button">Chép</button>
        </div>
        <label>Kết nối máy vào tài khoản Cloud này</label>
        <div class="code-box">
          <code id="cmdLogin">gravity-hub login --relay ${safeOrigin}</code>
          <button class="btn btn-ghost" data-copy="cmdLogin" type="button">Chép</button>
        </div>
      </div>
    </div>

    <div class="foot">NekoHub Zero-Trust Relay · Mã nguồn & AI chạy cục bộ 100% trên máy bạn</div>
  </div>

  <script>
    const ORIGIN = "${safeOrigin}";
    let authMode = "login";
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
        btn.textContent = "Đã chép";
        setTimeout(() => (btn.textContent = old), 1400);
      };
    });

    async function loadDevices() {
      const res = await fetch("/api/relay/devices");
      if (!res.ok) return;
      const data = await res.json();
      const list = $("devList");
      if (!data.devices || data.devices.length === 0) {
        list.innerHTML = '<div class="empty">Chưa có máy tính nào được ghép nối. Chạy lệnh bên dưới rồi nhập mã 6 ký tự ở trên.</div>';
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
        const del = document.createElement("button");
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

    async function boot() {
      const res = await fetch("/api/relay/me");
      if (!res.ok) {
        $("userBar").classList.add("hidden");
        $("dashView").classList.add("hidden");
        $("authView").classList.remove("hidden");
        return;
      }
      const data = await res.json();
      $("userEmail").textContent = data.user.displayName + " (" + data.user.email + ")";
      $("userBar").classList.remove("hidden");
      $("authView").classList.add("hidden");
      $("dashView").classList.remove("hidden");
      await loadDevices();
    }

    boot();
  </script>
</body>
</html>`;
}
