import { homeStyles } from './home_styles';

/** Public, dependency-free homepage. The connected product stays at /app. */
export function renderHomeHtml(origin: string): string {
  const safeOrigin = origin.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]!);

  const cat = `<svg viewBox="0 0 256 256" fill="none" aria-hidden="true"><path fill="#666363" d="M28 148C20 104 43 70 82 57c38-13 91-10 125 16 28 22 37 60 25 94-14 42-53 62-105 61-54-1-91-30-99-80Z"/><path fill="#F5F0E6" d="M61 133c-7-22-6-53 1-77 5-18 18-25 34-15 21-11 49-14 76-8 10-18 28-18 37 1 10 21 12 52 4 78-8 26-36 42-72 43-36 1-70-7-80-22Z"/><path fill="#858080" d="M31 136c31 23 72 38 117 41 33 2 61-7 84-29 3 24-7 47-29 62-23 16-59 22-100 16-43-6-71-31-77-63-2-10 0-19 5-27Z"/><ellipse cx="111" cy="103" rx="10" ry="15" fill="#2A2928"/><ellipse cx="157" cy="100" rx="10" ry="15" fill="#2A2928"/></svg>`;
  const icon = (paths: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const arrow = icon('<path d="M5 12h14m-6-6 6 6-6 6"/>');
  const diagonal = icon('<path d="M6 18 18 6M6 6h12v12"/>');
  const computer = icon('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 21h8m-4-5v5"/>');
  const phone = icon('<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 5h4m-3 14h2"/>');
  const hub = icon('<circle cx="12" cy="12" r="3"/><path d="M12 3v6m0 6v6M3 12h6m6 0h6"/><circle cx="12" cy="3" r="1"/><circle cx="21" cy="12" r="1"/><circle cx="12" cy="21" r="1"/><circle cx="3" cy="12" r="1"/>');

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#101211">
  <meta name="description" content="Rời bàn, vẫn trong mạch code. Điều khiển Antigravity, Claude Code, Codex, OpenCode và Neko Core trên máy tính của bạn, từ mọi màn hình.">
  <meta property="og:title" content="NekoHub — Rời bàn. Vẫn trong mạch code.">
  <meta property="og:description" content="AI ở nhà. Bạn ở bất cứ đâu. Một không gian cho mọi coding agent, trên máy tính của chính bạn.">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="vi_VN">
  <title>NekoHub — Rời bàn. Vẫn trong mạch code.</title>
  <style>${homeStyles}</style>
</head>
<body>
  <a class="skip" href="#main">Đi đến nội dung chính</a>
  <header class="header">
    <nav class="container nav" aria-label="Điều hướng chính">
      <a class="brand" href="/" aria-label="NekoHub — Trang chủ">${cat}<span>NekoHub</span><sup>LOCAL—FIRST</sup></a>
      <div class="nav-links"><a href="#overview">Khám phá</a><a href="#install">Cài đặt</a><a href="#faq">Hỏi &amp; đáp</a><a href="https://github.com/meiiie/neko-hub" target="_blank" rel="noopener noreferrer">GitHub ↗</a></div>
      <div class="nav-end"><a class="nav-login" href="/app">Đăng nhập</a><a class="button small" href="/app">Mở NekoHub ${diagonal}</a></div>
    </nav>
  </header>
  <main id="main">
    <section class="hero container" aria-labelledby="hero-title">
      <div class="hero-index mono"><span><i class="dot" aria-hidden="true"></i> MỘT KHÔNG GIAN. MỌI CODING AGENT.</span><span>AI Ở NHÀ. BẠN Ở BẤT CỨ ĐÂU.</span></div>
      <div class="hero-grid">
        <div class="hero-copy">
          <h1 id="hero-title"><span class="headline-top">Rời bàn.</span><br>Vẫn trong<br><em>mạch code.</em></h1>
          <p class="hero-intro">Máy tính lo chạy agent.<br>Bạn tiếp tục ý tưởng — từ điện thoại, laptop,<br class="desktop-break"> hay bất cứ nơi nào thấy thoải mái.</p>
          <div class="hero-actions"><a class="button" href="#install">Cài NekoHub ${arrow}</a><a class="text-link" href="#overview">Khám phá cách dùng <span aria-hidden="true">↓</span></a></div>
          <div class="hero-note"><span>Mã nguồn mở</span><span>Windows · macOS · Linux</span></div>
        </div>
        <figure class="hero-art" aria-label="Minh họa cùng một phiên Claude Code trên máy tính và điện thoại">
          <div class="art-label" aria-hidden="true">CÙNG MỘT PHIÊN. KHÁC MÀN HÌNH.</div>
          <div class="workspace" aria-hidden="true">
            <div class="windowbar"><div class="traffic"><i></i><i></i><i></i></div><span>nekohub / workspace</span><span>STUDIO PC</span></div>
            <div class="workspace-body">
              <aside class="ws-sidebar"><div class="ws-brand">${cat} NekoHub</div><div class="ws-label">MÁY TÍNH</div><div class="ws-host active"><i class="monitor"></i> Studio PC <i class="dot"></i></div><div class="ws-host"><i class="monitor"></i> MacBook Pro</div><div class="ws-label">DỰ ÁN</div><div class="ws-project"><span class="project-icon">N</span> neko-hub</div><div class="ws-session selected">Hoàn thiện giao diện</div><div class="ws-session">Review thay đổi</div><div class="ws-project"><span class="project-icon">W</span> website</div><div class="ws-label">AGENT</div><div class="ws-host"><span class="claude-mark">✳</span> Claude Code</div></aside>
              <div class="ws-main"><div class="ws-top"><span>neko-hub &nbsp;/&nbsp; <b>Hoàn thiện giao diện</b></span><span>⌘ K</span></div><div class="ws-conversation"><div class="user-message">Tiếp tục phần giao diện nhé.<br>Giữ mọi thứ thật gọn.</div><div class="agent-name"><span class="claude-mark">✳</span> Claude Code</div><p>Mình đã tinh chỉnh bố cục. Bạn có thể xem lại thay đổi ngay trên điện thoại.</p><div class="file-change"><span>▧ &nbsp; src/home.tsx</span><span>+24 −8</span></div><div class="code-lines"><div><span>+</span> &lt;main className="workspace"&gt;</div><div><span>+</span> &nbsp; &lt;AgentTimeline /&gt;</div></div></div><div class="ws-composer">Tiếp tục cuộc trò chuyện…<div class="composer-tools"><span>＋ &nbsp; Claude Code &nbsp;⌄</span><span class="send">↑</span></div></div></div>
            </div><div class="workspace-bottom"><span>◉ &nbsp; Studio PC đã kết nối</span><span>~/projects/neko-hub</span></div>
          </div>
          <div class="phone" aria-hidden="true"><div class="phone-island"></div><div class="phone-screen"><div class="phone-time"><span>9:41</span><span>▥ ▰</span></div><div class="phone-title">NekoHub <span>☰</span></div><div class="phone-host"><i class="dot"></i> Studio PC / neko-hub</div><div class="phone-message"><strong>✳ Claude Code</strong><p>Thay đổi đã sẵn sàng.<br>Bạn muốn xem lại không?</p><div class="phone-approval">Xem thay đổi &nbsp; →</div></div><div class="phone-home"></div></div></div>
          <div class="connection-label" aria-hidden="true">MÁY Ở NHÀ. BẠN Ở ĐÂU CŨNG ĐƯỢC.</div>
          <figcaption class="preview-caption">Giao diện minh họa · Không phải phiên đang chạy</figcaption>
        </figure>
      </div>
      <div class="agents"><p class="agents-label">KẾT NỐI NHỮNG AGENT<br> BẠN ĐÃ QUEN DÙNG</p><div class="agent-list" aria-label="Các coding agent được hỗ trợ"><span><b aria-hidden="true">◈</b> Antigravity</span><span><b class="claude-mark" aria-hidden="true">✳</b> Claude Code</span><span><b aria-hidden="true">⌘</b> Codex</span><span><b aria-hidden="true">▣</b> OpenCode</span><span><b aria-hidden="true">⌁</b> Neko Core</span></div></div>
    </section>

    <section id="overview" class="section container" aria-labelledby="overview-title">
      <div class="eyebrow">01 / Ít khoảng cách hơn</div>
      <div class="section-head"><h2 id="overview-title">Đổi màn hình.<br><em>Đừng đổi mạch nghĩ.</em></h2><p>Không chuyển dự án đi đâu cả. NekoHub kết nối các agent trên máy tính của bạn vào một không gian có thể mang theo.</p></div>
      <div class="feature-grid">
        <article class="feature-local"><div><div class="feature-number">[ 01 — LOCAL FIRST ]</div><h3>Máy của bạn. Quyền của bạn.</h3><p class="feature-text">Agent, mã nguồn và tài khoản AI ở lại trên máy tính. Bạn chọn kết nối trong mạng nội bộ, hoặc qua Cloud Relay khi ra ngoài.</p></div><div><div class="route-art" aria-hidden="true"><div class="route-node"><div class="route-icon">${computer}</div><span>MÁY CỦA BẠN</span></div><div class="route-node center"><div class="route-icon">${hub}</div><span>NEKOHUB</span></div><div class="route-node"><div class="route-icon">${phone}</div><span>BẤT CỨ ĐÂU</span></div></div><div class="route-label"><span>CODE &amp; AGENT Ở LẠI</span><span>Ý TƯỞNG ĐI CÙNG BẠN ↗</span></div></div></article>
        <div class="feature-stack"><article class="feature-small"><div class="feature-number">[ 02 — MULTI AGENT ]</div><h3>Đúng agent cho đúng việc.</h3><p class="feature-text">Antigravity cho dự án này, Claude Code cho dự án kia. Một nơi để chuyển giữa các phiên và các máy.</p><div class="tiny-switcher" aria-hidden="true"><span>✳ Claude Code</span><span>⌘ Codex</span><span>+3</span></div></article><article class="feature-small"><div class="feature-number">[ 03 — MỌI MÀN HÌNH ]</div><h3>Từ bàn làm việc đến túi áo.</h3><p class="feature-text">Tiếp tục cuộc trò chuyện, xem thay đổi và phản hồi agent ngay trong trình duyệt. Thêm PWA vào màn hình chính để mở nhanh hơn.</p><div class="device-bits" aria-hidden="true">${computer}<span></span>${phone}<span></span>${diagonal}</div></article></div>
      </div>
      <div class="feature-aside"><span>KHÔNG THAY AGENT. KHÔNG ĐỔI CÁCH LÀM VIỆC.</span><span>Máy tính chạy agent cần bật và có kết nối mạng.</span></div>
    </section>

    <section id="install" class="install-wrap" aria-labelledby="install-title"><div class="container">
      <div><div class="eyebrow">02 / Cho Neko một chỗ ở</div><h2 id="install-title">Một lệnh cài.<br><em>Cả không gian mở.</em></h2><p class="install-intro">Bắt đầu trên máy có coding agent của bạn. Cài NekoHub, mở đường dẫn trong terminal và tiếp tục công việc.</p><a class="text-link" href="https://github.com/meiiie/neko-hub" target="_blank" rel="noopener noreferrer">Xem mã nguồn trên GitHub ${diagonal}</a><div class="install-checks"><span>Mã nguồn mở · MIT</span><span>Không cần Docker</span></div></div>
      <div class="install-panel"><div class="terminal-bar"><span><i class="dot" aria-hidden="true"></i> NEKOHUB / QUICK START</span><span aria-hidden="true">↗</span></div><div class="os-tabs" role="tablist" aria-label="Hệ điều hành"><button type="button" role="tab" aria-selected="true" aria-controls="install-content" id="os-windows" data-os="windows">Windows</button><button type="button" role="tab" aria-selected="false" aria-controls="install-content" id="os-macos" data-os="macos" tabindex="-1">macOS</button><button type="button" role="tab" aria-selected="false" aria-controls="install-content" id="os-linux" data-os="linux" tabindex="-1">Linux</button></div><div class="install-content" id="install-content" role="tabpanel" aria-labelledby="os-windows" tabindex="0"><p class="step-label">01 &nbsp; CHẠY TRONG <span id="shell-name">POWERSHELL</span></p><div class="command-box"><code id="install-command">irm ${safeOrigin}/install.ps1 | iex</code><div class="command-bottom"><span id="os-hint">Windows x64</span><button type="button" class="copy" id="copy-command">Sao chép ↗</button></div></div><div class="step-two"><p class="step-label">02 &nbsp; MỞ KHÔNG GIAN CỦA BẠN</p><p>Mở Local URL được in trong terminal. Muốn kết nối từ xa? Chạy <code>nekohub login</code> rồi <a class="install-link" href="/app">đăng nhập và ghép máy</a>.</p></div><div class="download-row"><a id="direct-download" href="/dl/windows">Tải tệp cài đặt trực tiếp ↓</a><span id="download-label">.exe / x86_64</span></div></div></div>
    </div></section>

    <section id="faq" class="section container faq" aria-labelledby="faq-title"><div><div class="eyebrow">03 / Trước khi rời bàn</div><h2 id="faq-title">Có thể bạn<br>đang tự hỏi.</h2><p class="faq-intro">Một vài điều nên biết để bắt đầu cùng NekoHub.</p></div><div><details><summary>Tôi cần cài gì trước NekoHub?</summary><p>Ít nhất một coding agent được hỗ trợ trên máy tính: Antigravity, Claude Code, Codex, OpenCode hoặc Neko Core. NekoHub giúp bạn điều khiển các agent đó, không thay thế agent hay cung cấp tài khoản AI.</p></details><details><summary>Mã nguồn có được đưa lên cloud không?</summary><p>Agent, mã nguồn dự án và thông tin đăng nhập AI được giữ trên máy tính của bạn. Khi dùng Cloud Relay, lưu lượng điều khiển và nội dung hiển thị đi qua relay để tới thiết bị của bạn. Bạn có thể dùng mạng nội bộ hoặc tự host relay để tự quản lý đường truyền.</p></details><details><summary>Tôi có thể dùng trên điện thoại không?</summary><p>Có. Mở NekoHub bằng trình duyệt trên điện thoại hoặc thêm PWA vào màn hình chính. Máy tính chạy agent cần bật và có kết nối mạng. Dự án cũng có ứng dụng iOS tự cài; đây không phải bản phát hành App Store.</p></details><details><summary>Có cần tài khoản để dùng không?</summary><p>Không cần tài khoản NekoHub khi dùng trực tiếp trong mạng nội bộ. Để truy cập từ xa qua Cloud Relay, đăng nhập vào cổng NekoHub và ghép nối máy tính của bạn. Chi phí và tài khoản coding agent vẫn do bạn quản lý riêng.</p></details></div></section>

    <section class="closing container" aria-labelledby="closing-title"><div><h2 id="closing-title">Cứ đi đi.<br><em>Neko ở đây.</em></h2><p>AI ở nhà. Bạn ở bất cứ đâu.</p></div><div class="closing-end"><a class="button" href="#install">Đón Neko về máy ${arrow}</a><span class="mono">WINDOWS · MACOS · LINUX</span></div></section>
  </main>
  <footer class="footer container"><div class="footer-brand">${cat}<span>NekoHub &nbsp;/&nbsp; A little closer to your agents.</span></div><div class="footer-links"><a href="https://github.com/meiiie/neko-hub" target="_blank" rel="noopener noreferrer">GitHub ↗</a><a href="https://github.com/meiiie/neko-hub/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">MIT License</a><a href="/app">Mở NekoHub ↗</a></div></footer>
  <div id="toast" class="toast" role="status" aria-live="polite"></div>
  <script>
    (() => {
      const command = document.getElementById('install-command');
      const windowsCommand = command.textContent;
      const unixCommand = windowsCommand.replace(/^irm /, 'curl -fsSL ').replace('/install.ps1 | iex', '/install.sh | sh');
      const platforms = {
        windows: { command: windowsCommand, shell: 'POWERSHELL', hint: 'Windows x64', file: '.exe / x86_64' },
        macos: { command: unixCommand, shell: 'TERMINAL', hint: 'macOS · Apple Silicon (M1 trở lên)', file: 'binary / arm64' },
        linux: { command: unixCommand, shell: 'TERMINAL', hint: 'Linux x64', file: 'binary / x86_64' },
      };
      const tabs = Array.from(document.querySelectorAll('[data-os]'));
      function selectOS(tab) {
        const platform = platforms[tab.dataset.os];
        tabs.forEach((item) => { const active = item === tab; item.setAttribute('aria-selected', String(active)); item.tabIndex = active ? 0 : -1; });
        command.textContent = platform.command;
        document.getElementById('shell-name').textContent = platform.shell;
        document.getElementById('os-hint').textContent = platform.hint;
        document.getElementById('download-label').textContent = platform.file;
        document.getElementById('direct-download').href = '/dl/' + tab.dataset.os;
        document.getElementById('install-content').setAttribute('aria-labelledby', tab.id);
      }
      tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => selectOS(tab));
        tab.addEventListener('keydown', (event) => {
          let next;
          if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
          if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
          if (event.key === 'Home') next = 0;
          if (event.key === 'End') next = tabs.length - 1;
          if (next === undefined) return;
          event.preventDefault(); tabs[next].focus(); selectOS(tabs[next]);
        });
      });
      let toastTimer;
      const toast = document.getElementById('toast');
      document.getElementById('copy-command').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(command.textContent); toast.textContent = 'Đã sao chép. Dán lệnh vào terminal để cài đặt.'; }
        catch { const selection = window.getSelection(); const range = document.createRange(); range.selectNodeContents(command); selection.removeAllRanges(); selection.addRange(range); toast.textContent = 'Hãy nhấn Ctrl+C hoặc chạm giữ để sao chép lệnh đã chọn.'; }
        clearTimeout(toastTimer); toast.classList.add('visible'); toastTimer = setTimeout(() => toast.classList.remove('visible'), 4500);
      });
    })();
  </script>
</body>
</html>`;
}
