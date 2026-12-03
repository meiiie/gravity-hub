import { homeStyles } from './home_styles';

/** Public homepage with optional, locally bundled motion. Product stays at /app. */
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

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#064b60">
  <meta name="description" content="Rời bàn, vẫn trong mạch code. Điều khiển Antigravity, Claude Code, Codex, OpenCode và Neko Core trên máy tính của bạn, từ mọi màn hình.">
  <meta property="og:title" content="NekoHub — Rời bàn. Vẫn trong mạch code.">
  <meta property="og:description" content="AI ở nhà. Bạn ở bất cứ đâu. Một không gian cho mọi coding agent, trên máy tính của chính bạn.">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="vi_VN">
  <title>NekoHub — Rời bàn. Vẫn trong mạch code.</title>
  <link rel="icon" href="/home-assets/neko.svg" type="image/svg+xml">
  <link rel="preload" as="font" href="/home-assets/bricolage-vietnamese.woff2" type="font/woff2" crossorigin>
  <link rel="preload" as="image" href="/home-assets/aqua-meadow.webp" fetchpriority="high">
  <style>${homeStyles}</style>
</head>
<body>
  <a class="skip" href="#main">Đi đến nội dung chính</a>
  <header class="header">
    <nav class="nav" aria-label="Điều hướng chính">
      <a class="brand" href="/" aria-label="NekoHub — Trang chủ">${cat}<span>NekoHub</span></a>
      <div class="nav-links"><a href="#overview">Khám phá</a><a href="#install">Cài đặt</a></div>
      <a class="nav-open" href="/app" data-magnetic>Mở NekoHub <span aria-hidden="true">↗</span></a>
    </nav>
  </header>
  <main id="main">
    <section class="hero" aria-labelledby="hero-title">
      <div class="world" aria-hidden="true">
        <div class="scene-scroll"><div class="scene-depth"><img class="scene-image" src="/home-assets/aqua-meadow.webp" alt="" width="1536" height="1024" fetchpriority="high"></div></div>
        <div class="galaxy-scroll"><div class="galaxy-depth"><div class="galaxy-orbit"><img class="galaxy-spin" src="/home-assets/aqua-galaxy.webp" alt="" width="1024" height="1024"></div></div></div>
        <div class="grass-depth"><div class="grass-breath"></div></div>
        <div class="fireflies">${Array.from({ length: 14 }, (_, i) => `<i style="--x:${[12,76,27,88,43,66,17,83,37,58,8,94,46,71][i]}%;--y:${[55,47,69,64,42,73,37,29,84,58,79,83,31,88][i]}%"></i>`).join('')}</div>
        <div class="pointer-light"></div><div class="ripple-pool">${'<i></i>'.repeat(6)}</div>
      </div>
      <div class="hero-shade" aria-hidden="true"></div>
      <div class="hero-content container">
        <div class="hero-main"><div class="hero-copy"><h1 id="hero-title" aria-label="NekoHub"><span aria-hidden="true">${[...'NekoHub'].map(letter => `<span class="title-letter">${letter}</span>`).join('')}</span></h1><p class="hero-subtitle">AI ở nhà. Bạn ở bất cứ đâu.</p></div><a class="button hero-cta" href="#install" data-magnetic>Bắt đầu ${diagonal}</a></div>
        <div class="hero-foot"><span class="hero-caption"><span>LOCAL FIRST</span><span>OPEN SOURCE</span></span><a class="scroll-cue" href="#overview" aria-label="Khám phá NekoHub"><span aria-hidden="true">↓</span></a><div class="scene-controls"><span class="interaction-hint" aria-hidden="true">CHẠM NHẸ VÀO KHOẢNG TRỜI</span><button id="motion-toggle" class="motion-toggle" type="button" aria-pressed="false" hidden><span class="motion-symbol" aria-hidden="true">Ⅱ</span><span class="sr-only">Tắt chuyển động</span></button></div></div>
      </div>
    </section>

    <div class="agent-strip"><div class="container"><div class="agent-list" aria-label="Các coding agent được hỗ trợ"><span>Antigravity</span><span>Claude Code</span><span>Codex</span><span>OpenCode</span><span>Neko Core</span></div></div></div>

    <section id="overview" class="section overview" aria-labelledby="overview-title"><div class="container">
      <div class="section-head"><h2 id="overview-title">Ít ràng buộc.<br><em>Nhiều tự do.</em></h2><div class="connection-art" aria-hidden="true"><span>${computer}</span><i></i><span class="connection-neko">${cat}</span><i></i><span>${phone}</span></div></div>
      <div class="feature-grid"><article><span class="feature-number">01 / LOCAL FIRST</span><h3>Máy của bạn.</h3><p>Agent và mã nguồn ở lại máy.</p></article><article><span class="feature-number">02 / MULTI AGENT</span><h3>Mọi agent.</h3><p>Đổi phiên. Đổi máy. Giữ mạch nghĩ.</p></article><article><span class="feature-number">03 / MỌI MÀN HÌNH</span><h3>Tự do kết nối.</h3><p>Mở từ điện thoại, laptop, bất cứ đâu.</p></article></div>
    </div></section>

    <section id="install" class="install-wrap" aria-labelledby="install-title"><div class="container">
      <div class="install-heading"><div class="eyebrow">BẮT ĐẦU Ở ĐÂY</div><h2 id="install-title">Một lệnh.<br><em>Rộng mở.</em></h2><p class="install-intro">Cài trên máy có coding agent của bạn.</p><a class="text-link" href="https://github.com/meiiie/neko-hub" target="_blank" rel="noopener noreferrer">GitHub ${diagonal}</a></div>
      <div class="install-panel"><div class="terminal-bar"><span><i class="dot" aria-hidden="true"></i> NEKOHUB / QUICK START</span><span aria-hidden="true">↗</span></div><div class="os-tabs" role="tablist" aria-label="Hệ điều hành"><button type="button" role="tab" aria-selected="true" aria-controls="install-content" id="os-windows" data-os="windows">Windows</button><button type="button" role="tab" aria-selected="false" aria-controls="install-content" id="os-macos" data-os="macos" tabindex="-1">macOS</button><button type="button" role="tab" aria-selected="false" aria-controls="install-content" id="os-linux" data-os="linux" tabindex="-1">Linux</button></div><div class="install-content" id="install-content" role="tabpanel" aria-labelledby="os-windows" tabindex="0"><p class="step-label">01 &nbsp; CHẠY TRONG <span id="shell-name">POWERSHELL</span></p><div class="command-box"><code id="install-command">irm ${safeOrigin}/install.ps1 | iex</code><div class="command-bottom"><span id="os-hint">Windows x64</span><button type="button" class="copy" id="copy-command">Sao chép ↗</button></div></div><div class="step-two"><p class="step-label">02 &nbsp; MỞ KHÔNG GIAN CỦA BẠN</p><p>Mở Local URL được in trong terminal. Muốn kết nối từ xa? Chạy <code>nekohub login</code> rồi <a class="install-link" href="/app">đăng nhập và ghép máy</a>.</p></div><div class="download-row"><a id="direct-download" href="/dl/windows">Tải tệp cài đặt trực tiếp ↓</a><span id="download-label">.exe / x86_64</span></div></div></div>
    </div></section>

    <section id="faq" class="section container faq" aria-labelledby="faq-title"><div><div class="eyebrow">HỎI &amp; ĐÁP</div><h2 id="faq-title">Cần biết.</h2></div><div><details><summary>Cần có gì trước?</summary><p>Ít nhất một coding agent được hỗ trợ trên máy tính: Antigravity, Claude Code, Codex, OpenCode hoặc Neko Core. NekoHub giúp bạn điều khiển các agent đó, không thay thế agent hay cung cấp tài khoản AI.</p></details><details><summary>Code đi đâu?</summary><p>Agent, mã nguồn dự án và thông tin đăng nhập AI được giữ trên máy tính của bạn. Khi dùng Cloud Relay, lưu lượng điều khiển và nội dung hiển thị đi qua relay để tới thiết bị của bạn. Bạn có thể dùng mạng nội bộ hoặc tự host relay để tự quản lý đường truyền.</p></details><details><summary>Dùng điện thoại được chứ?</summary><p>Có. Mở NekoHub bằng trình duyệt trên điện thoại hoặc thêm PWA vào màn hình chính. Máy tính chạy agent cần bật và có kết nối mạng. Dự án cũng có ứng dụng iOS tự cài; đây không phải bản phát hành App Store.</p></details><details><summary>Có cần tài khoản?</summary><p>Không cần tài khoản NekoHub khi dùng trực tiếp trong mạng nội bộ. Để truy cập từ xa qua Cloud Relay, đăng nhập vào cổng NekoHub và ghép nối máy tính của bạn. Chi phí và tài khoản coding agent vẫn do bạn quản lý riêng.</p></details></div></section>

    <section class="closing" aria-labelledby="closing-title"><div class="closing-orbit" aria-hidden="true"></div><div class="container"><h2 id="closing-title">Cứ đi thôi.</h2><a class="button" href="/app" data-magnetic>Mở NekoHub ${arrow}</a></div></section>
  </main>
  <footer class="footer container"><a class="footer-brand" href="/">${cat}<span>NekoHub</span></a><div class="footer-links"><a href="https://github.com/meiiie/neko-hub" target="_blank" rel="noopener noreferrer">GitHub ↗</a><a href="https://github.com/meiiie/neko-hub/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">MIT License</a><a href="#faq">Hỏi &amp; đáp</a></div></footer>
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
  <script src="/home-assets/motion.js" defer></script>
</body>
</html>`;
}
