/** Public, dependency-free homepage. The connected product stays at /app. */
export function renderHomeHtml(origin: string): string {
  const safeOrigin = origin.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]!);

  const cat = `<svg viewBox="0 0 256 256" fill="none" aria-hidden="true"><path fill="#666363" d="M28 148C20 104 43 70 82 57c38-13 91-10 125 16 28 22 37 60 25 94-14 42-53 62-105 61-54-1-91-30-99-80Z"/><path fill="#F5F0E6" d="M61 133c-7-22-6-53 1-77 5-18 18-25 34-15 21-11 49-14 76-8 10-18 28-18 37 1 10 21 12 52 4 78-8 26-36 42-72 43-36 1-70-7-80-22Z"/><path fill="#858080" d="M31 136c31 23 72 38 117 41 33 2 61-7 84-29 3 24-7 47-29 62-23 16-59 22-100 16-43-6-71-31-77-63-2-10 0-19 5-27Z"/><ellipse cx="111" cy="103" rx="10" ry="15" fill="#2A2928"/><ellipse cx="157" cy="100" rx="10" ry="15" fill="#2A2928"/></svg>`;

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#111114">
  <meta name="description" content="Một không gian cho Antigravity, Claude Code, Codex, OpenCode và Neko Core. Điều khiển các AI coding agent trên máy tính của bạn, từ bất cứ đâu.">
  <meta property="og:title" content="NekoHub — AI ở nhà. Bạn ở bất cứ đâu.">
  <meta property="og:description" content="Các coding agent, mọi máy tính, một không gian. Mã nguồn mở. Local-first.">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="vi_VN">
  <title>NekoHub — AI ở nhà. Bạn ở bất cứ đâu.</title>
  <style>
    :root { color-scheme: dark; --bg:#111114; --canvas:#0b0b0e; --surface:#18181d; --hover:#202025; --line:#2b2b31; --soft-line:#232329; --ink:#f0f0f4; --body:#c6c6ce; --muted:#a0a0ab; --quiet:#777782; --accent:#e3aa89; --green:#a3c39b; --mono:ui-monospace,SFMono-Regular,Consolas,monospace; --ease:cubic-bezier(.19,1,.22,1); }
    * { box-sizing:border-box; }
    html { scroll-behavior:smooth; scroll-padding-top:94px; }
    body { margin:0; background:var(--bg); color:var(--ink); font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; -webkit-font-smoothing:antialiased; }
    a { color:inherit; text-decoration:none; }
    button { font:inherit; cursor:pointer; }
    button, a, summary { -webkit-tap-highlight-color:transparent; }
    button:focus-visible, a:focus-visible, summary:focus-visible { outline:2px solid var(--accent); outline-offset:5px; }
    ::selection { color:var(--bg); background:var(--accent); }
    .container { width:min(1160px,calc(100% - 80px)); margin-inline:auto; }
    .skip { position:fixed; top:-80px; left:20px; background:var(--ink); color:var(--bg); padding:12px 20px; z-index:20; }
    .skip:focus { top:12px; }
    .header { border-bottom:1px solid var(--soft-line); }
    .nav { min-height:84px; display:flex; align-items:center; justify-content:space-between; gap:28px; }
    .brand { display:inline-flex; align-items:center; gap:10px; font-size:20px; font-weight:620; letter-spacing:-.7px; }
    .brand svg { width:38px; height:38px; }
    .nav-links { display:flex; align-items:center; gap:30px; font-size:13px; color:var(--muted); }
    .nav-links a:hover, .footer a:hover, .text-link:hover { color:var(--ink); }
    .nav-end { display:flex; align-items:center; gap:24px; font-size:13px; }
    .nav-login { color:var(--body); }
    .button { display:inline-flex; align-items:center; justify-content:center; gap:20px; min-height:48px; padding:0 23px; border-radius:7px; border:1px solid var(--ink); background:var(--ink); color:var(--bg); font-size:14px; font-weight:600; transition:background .2s,transform .3s var(--ease); }
    .button:hover { background:#fff; transform:translateY(-2px); }
    .button.small { min-height:36px; padding:0 14px; font-size:12px; gap:16px; border-radius:5px; }
    .arrow { font-size:19px; line-height:1; font-weight:400; }
    .eyebrow { font:11px/1.7 var(--mono); letter-spacing:1.6px; text-transform:uppercase; color:var(--muted); }
    .eyebrow .spark { color:var(--accent); padding-right:9px; font-size:15px; }
    .hero { padding-top:77px; }
    .hero-top { display:grid; grid-template-columns:1.45fr 1fr; align-items:end; gap:55px; margin-top:21px; margin-bottom:48px; }
    h1 { font-size:clamp(46px,5.5vw,76px); line-height:1.14; letter-spacing:-3.5px; font-weight:530; margin:0; }
    h1 span { color:var(--quiet); }
    .hero-intro { padding-bottom:3px; max-width:380px; justify-self:end; }
    .hero-intro p { font-size:15px; line-height:1.8; color:var(--muted); margin:0 0 24px; }
    .hero-actions { display:flex; align-items:center; gap:25px; }
    .text-link { display:inline-flex; align-items:center; gap:10px; font-size:13px; color:var(--body); }
    .product-stage { position:relative; }
    .product { background:var(--canvas); border:1px solid #35353b; border-radius:11px; overflow:hidden; box-shadow:0 30px 75px -40px #000; }
    .window-bar { height:41px; background:#16161a; border-bottom:1px solid var(--line); display:flex; align-items:center; justify-content:space-between; padding:0 17px; font:10px var(--mono); color:var(--muted); }
    .traffic { display:flex; gap:5px; width:54px; }
    .traffic i { width:7px; height:7px; background:#45454d; border-radius:50%; }
    .preview-label { color:var(--muted); font-size:10px; }
    .product-body { min-height:435px; display:grid; grid-template-columns:205px minmax(0,1fr) 205px; }
    .sidebar { background:#121215; border-right:1px solid var(--soft-line); padding:21px 13px; }
    .mini-brand { display:flex; align-items:center; gap:7px; font-size:13px; font-weight:600; padding:0 6px 25px; }
    .mini-brand svg { width:25px; height:25px; }
    .sidebar-label { color:var(--quiet); font:9px var(--mono); letter-spacing:1px; padding:0 9px 11px; }
    .machine { padding:9px; display:flex; align-items:center; gap:9px; font-size:11px; color:var(--muted); }
    .machine.active { background:#232328; color:var(--ink); border-radius:5px; }
    .machine .dot { margin-left:auto; }
    .monitor { width:13px; height:10px; border:1px solid currentColor; border-radius:2px; position:relative; opacity:.8; }
    .monitor:after { content:''; width:5px; border-bottom:1px solid currentColor; position:absolute; bottom:-4px; left:3px; }
    .dot { display:inline-block; width:5px; height:5px; border-radius:50%; background:var(--green); flex-shrink:0; }
    .project-label { margin-top:28px; }
    .project-row { font-size:11px; color:var(--muted); padding:9px; display:flex; align-items:center; gap:10px; }
    .project-icon { font:10px var(--mono); width:20px; height:20px; border:1px solid var(--line); border-radius:4px; display:grid; place-items:center; }
    .project-row.selected { color:var(--ink); }
    .session-row { font-size:10px; color:var(--muted); padding:8px 0 8px 39px; }
    .session-row.selected { color:var(--accent); }
    .chat { min-width:0; display:flex; flex-direction:column; }
    .chat-top { min-height:49px; border-bottom:1px solid var(--soft-line); padding:0 23px; display:flex; align-items:center; justify-content:space-between; gap:10px; font-size:10px; color:var(--muted); }
    .chat-top strong { color:var(--body); font-weight:400; }
    .chat-content { padding:26px 30px 15px; flex:1; font-size:12px; line-height:1.8; }
    .chat-user { background:#1d1d23; border:1px solid #28282f; padding:10px 14px; margin:0 0 23px 35px; border-radius:9px 9px 2px 9px; color:var(--body); }
    .agent-name { display:flex; align-items:center; gap:8px; font-size:10px; font-weight:600; margin-bottom:9px; }
    .agent-icon { color:var(--accent); font-size:19px; }
    .chat-answer { color:var(--body); margin:0 0 16px; }
    .activity { border-left:1px solid #3c3c42; margin-left:8px; padding-left:15px; font:10px/2.3 var(--mono); color:var(--muted); }
    .activity span { color:var(--green); margin-right:9px; }
    .diff { margin-top:14px; display:flex; align-items:center; justify-content:space-between; padding:8px 12px; border:1px solid var(--line); border-radius:5px; font:10px var(--mono); color:var(--muted); }
    .diff em { font-style:normal; color:var(--green); }
    .composer { margin:3px 21px 17px; padding:12px 13px 9px; background:#17171c; border:1px solid #303037; border-radius:8px; }
    .composer-placeholder { font-size:11px; color:var(--quiet); }
    .composer-bottom { display:flex; align-items:center; justify-content:space-between; margin-top:17px; font-size:9px; color:var(--muted); }
    .send { background:#dddde4; color:#17171c; border-radius:4px; width:20px; height:20px; display:grid; place-items:center; font-size:14px; }
    .inspector { border-left:1px solid var(--soft-line); padding:20px 17px; font-size:10px; }
    .inspector-title { color:var(--body); margin-bottom:24px; }
    .inspector dl { margin:0; }
    .inspector dt { color:var(--quiet); margin-top:18px; margin-bottom:7px; }
    .inspector dd { color:var(--body); margin:0; line-height:1.8; }
    .inspector .file { margin-top:11px; font:9px var(--mono); color:var(--muted); }
    .phone { position:absolute; width:174px; right:32px; bottom:-37px; border:4px solid #3c3c42; border-radius:27px; background:#101014; padding:14px 12px 17px; box-shadow:0 14px 35px #0008; transform:rotate(4deg); }
    .phone-island { width:51px; height:11px; border-radius:20px; margin:0 auto 15px; background:#000; }
    .phone-time { font:9px var(--mono); display:flex; justify-content:space-between; color:var(--body); margin-bottom:17px; }
    .phone-title { font-size:11px; margin-bottom:4px; }
    .phone-sub { font-size:8px; color:var(--muted); margin-bottom:19px; }
    .phone-card { background:#1e1e24; border:1px solid var(--line); padding:10px 9px; border-radius:7px; font-size:9px; line-height:1.7; }
    .phone-card strong { font-weight:500; color:var(--accent); }
    .phone-card p { margin:6px 0 10px; color:var(--body); }
    .phone-approval { background:#e0e0e5; color:#161619; text-align:center; padding:5px; border-radius:3px; font-size:8px; }
    .phone-home { width:46px; height:3px; border-radius:3px; background:#686873; margin:24px auto 0; }
    .preview-caption { display:flex; align-items:center; gap:8px; color:var(--quiet); font-size:11px; margin:16px 0 0 2px; }
    .agents { display:flex; justify-content:space-between; align-items:center; gap:20px; padding:62px 0 46px; border-bottom:1px solid var(--line); color:var(--muted); font-size:15px; letter-spacing:-.3px; }
    .agents-label { max-width:115px; font:10px/1.8 var(--mono); letter-spacing:.8px; color:var(--quiet); }
    .agents span:not(.agents-label) { display:inline-flex; gap:10px; align-items:center; white-space:nowrap; }
    .agent-symbol { font-size:22px; font-weight:400; color:#d1d1d9; }
    .section { padding-block:100px; border-bottom:1px solid var(--line); }
    .section-heading { display:grid; grid-template-columns:1fr 1fr; gap:50px; align-items:end; margin-top:17px; margin-bottom:47px; }
    h2 { font-size:clamp(30px,3.2vw,43px); letter-spacing:-1.7px; line-height:1.25; font-weight:500; margin:0; }
    .section-heading>p { max-width:380px; justify-self:end; margin:0; color:var(--muted); font-size:14px; line-height:1.9; }
    .features { display:grid; grid-template-columns:repeat(3,1fr); }
    .feature { padding:3px 30px 0; border-left:1px solid var(--line); }
    .feature:first-child { padding-left:0; border-left:0; }
    .feature:last-child { padding-right:0; }
    .feature-number { color:var(--accent); font:11px var(--mono); margin-bottom:28px; }
    h3 { font-size:16px; font-weight:500; letter-spacing:-.3px; margin:0 0 13px; }
    .feature p { font-size:13px; line-height:1.9; color:var(--muted); margin:0; max-width:295px; }
    .feature code { font:11px var(--mono); color:var(--body); }
    .install { display:grid; grid-template-columns:1fr 1.2fr; gap:85px; }
    .install h2 { margin-top:19px; }
    .install-intro { font-size:14px; line-height:1.9; color:var(--muted); max-width:310px; margin:20px 0; }
    .install-note { display:inline-flex; align-items:center; gap:9px; font:10px var(--mono); color:var(--muted); margin-top:15px; }
    .install-panel { border:1px solid var(--line); border-radius:9px; background:#141418; overflow:hidden; }
    .os-tabs { display:flex; gap:23px; padding:0 23px; border-bottom:1px solid var(--line); }
    .os-tabs button { position:relative; min-height:53px; border:0; border-bottom:2px solid transparent; padding:0 0 1px; background:none; color:var(--muted); font-size:12px; }
    .os-tabs button[aria-selected="true"] { color:var(--ink); border-color:var(--accent); }
    .install-content { padding:25px 23px; }
    .step-label { font:10px var(--mono); letter-spacing:.5px; color:var(--muted); margin:0 0 12px; }
    .command-box { padding:15px; border:1px solid var(--line); background:var(--canvas); border-radius:5px; }
    .command-box code { display:block; overflow-wrap:anywhere; font:11px/1.9 var(--mono); color:var(--body); user-select:all; }
    .command-bottom { margin-top:13px; display:flex; justify-content:space-between; align-items:center; gap:8px; color:var(--quiet); font-size:10px; }
    .copy { border:1px solid #38383f; border-radius:4px; color:var(--body); background:#212127; padding:6px 10px; font-size:10px; min-width:82px; }
    .copy:hover { background:#2d2d34; }
    .step-two { margin-top:27px; padding-top:24px; border-top:1px solid var(--line); }
    .step-two p { font-size:12px; line-height:1.9; color:var(--muted); margin:0; }
    .step-two code { color:var(--ink); font:11px var(--mono); }
    .download-row { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-top:23px; font-size:11px; }
    .download-row a { color:var(--body); text-decoration:underline; text-underline-offset:4px; }
    .download-row span { color:var(--quiet); font:9px var(--mono); }
    .install-link { color:var(--ink); text-decoration:underline; text-underline-offset:3px; }
    .faq { display:grid; grid-template-columns:1fr 1.2fr; gap:85px; }
    .faq h2 { margin-top:17px; }
    details { border-bottom:1px solid var(--line); }
    details:first-child { border-top:1px solid var(--line); }
    summary { list-style:none; display:flex; align-items:center; justify-content:space-between; cursor:pointer; padding:23px 0; font-size:14px; gap:20px; line-height:1.6; }
    summary::-webkit-details-marker { display:none; }
    summary:after { content:'+'; color:var(--muted); font-size:20px; font-weight:300; }
    details[open] summary:after { content:'−'; }
    details p { margin:0 30px 24px 0; font-size:13px; color:var(--muted); line-height:1.9; }
    .closing { padding:75px 0; display:flex; align-items:center; justify-content:space-between; gap:30px; }
    .closing h2 { font-size:30px; }
    .closing p { color:var(--muted); font-size:13px; margin:12px 0 0; }
    .footer { display:flex; align-items:center; justify-content:space-between; padding:24px 0 30px; border-top:1px solid var(--line); color:var(--quiet); font-size:11px; gap:20px; }
    .footer-brand { display:flex; align-items:center; gap:10px; }
    .footer-brand svg { width:24px; height:24px; }
    .footer-links { display:flex; gap:23px; }
    .toast { position:fixed; bottom:24px; left:50%; transform:translate(-50%,12px); opacity:0; visibility:hidden; border:1px solid #42424a; border-radius:7px; background:#24242b; padding:12px 19px; font-size:12px; box-shadow:0 5px 20px #0005; z-index:10; transition:opacity .2s,transform .2s; max-width:calc(100% - 32px); width:max-content; }
    .toast.visible { opacity:1; visibility:visible; transform:translate(-50%,0); }
    @media(min-width:801px) { .hero-top { animation:enter .7s var(--ease) both; } .product-stage { animation:enter 1s .1s var(--ease) both; } }
    @keyframes enter { from { opacity:0; transform:translateY(15px); } to { opacity:1; transform:translateY(0); } }
    @media(max-width:1050px) { .nav-links { gap:20px; } .product-body { grid-template-columns:180px minmax(0,1fr); } .inspector { display:none; } .phone { right:22px; bottom:-48px; width:158px; } .hero-top { gap:30px; } h1 { letter-spacing:-2.5px; } .hero-actions { gap:16px; } .hero-actions .button { padding:0 17px; } .agents { flex-wrap:wrap; justify-content:center; gap:26px; padding-top:78px; } .agents-label { max-width:none; flex-basis:100%; text-align:center; } .install,.faq { gap:45px; } }
    @media(max-width:800px) { .container { width:calc(100% - 40px); } .nav { min-height:72px; gap:15px; } .nav-links { display:none; } .nav-end { gap:18px; } .hero { padding-top:50px; } .hero-top { grid-template-columns:1fr; gap:22px; margin-top:18px; margin-bottom:34px; } h1 { font-size:58px; } .hero-intro { max-width:440px; justify-self:start; } .hero-intro p { font-size:14px; margin-bottom:23px; } .phone { right:18px; } .section { padding-block:65px; } .section-heading { grid-template-columns:1fr; gap:22px; margin-bottom:36px; } .section-heading>p { justify-self:start; } .feature { padding-inline:21px; } .install,.faq { grid-template-columns:1fr; gap:35px; } .install-intro { max-width:440px; } .install-note { margin-top:0; } .faq { gap:30px; } }
    @media(max-width:540px) { h1 { font-size:45px; letter-spacing:-2.1px; line-height:1.18; } .eyebrow { font-size:9px; letter-spacing:1.1px; } .nav-login { display:none; } .brand { font-size:18px; } .brand svg { width:33px; height:33px; } .nav-end .button { min-height:35px; font-size:11px; gap:10px; } .hero { padding-top:37px; } .hero-intro p { max-width:335px; } .hero-actions { gap:23px; } .hero-actions .button { font-size:13px; min-height:45px; } .product { border-radius:8px; } .window-bar { padding-inline:12px; } .window-bar>span:nth-child(2) { font-size:9px; } .product-body { grid-template-columns:minmax(0,1fr); min-height:403px; } .sidebar { display:none; } .chat-top { padding-inline:15px; } .chat-content { padding:22px 18px 14px; } .chat-user { margin-left:24px; font-size:11px; } .chat-answer { font-size:11px; } .composer { margin:0 13px 14px; } .phone { display:none; } .preview-caption { font-size:10px; margin-top:12px; } .agents { padding:32px 0; gap:21px 24px; font-size:12px; } .agents-label { font-size:9px; } .agent-symbol { font-size:18px; } h2 { font-size:31px; letter-spacing:-1.2px; } .features { grid-template-columns:1fr; } .feature,.feature:first-child,.feature:last-child { border-left:0; border-top:1px solid var(--line); padding:23px 0; display:grid; grid-template-columns:35px 1fr; gap:10px; } .feature-number { grid-row:span 2; margin:4px 0 0; } .feature h3 { margin:0; } .feature p { max-width:none; } .section-heading { margin-bottom:28px; } .os-tabs { gap:25px; padding-inline:18px; } .install-content { padding:22px 17px; } .closing { align-items:flex-start; flex-direction:column; padding-block:50px; } .closing h2 { font-size:27px; } .footer { align-items:flex-start; flex-direction:column; gap:17px; } .footer-links { flex-wrap:wrap; gap:20px; } }
    @media(prefers-reduced-motion:reduce) { html { scroll-behavior:auto; } *,*::before,*::after { animation:none!important; transition:none!important; } }
  </style>
</head>
<body>
  <a href="#main" class="skip">Đến nội dung chính</a>
  <header class="header">
    <nav class="nav container" aria-label="Điều hướng chính">
      <a class="brand" href="/" aria-label="NekoHub — Trang chủ">${cat}<span>NekoHub</span></a>
      <div class="nav-links"><a href="#overview">Tổng quan</a><a href="#install">Cài đặt</a><a href="#faq">Hỏi &amp; đáp</a><a href="https://github.com/meiiie/neko-hub" target="_blank" rel="noopener noreferrer">GitHub ↗</a></div>
      <div class="nav-end"><a href="/app" class="nav-login">Đăng nhập</a><a class="button small" href="/app">Mở NekoHub <span class="arrow" aria-hidden="true">↗</span></a></div>
    </nav>
  </header>
  <main id="main">
    <section class="hero container" aria-labelledby="hero-title">
      <div class="eyebrow"><span class="spark" aria-hidden="true">✳</span> Mọi agent. Mọi máy tính. Một không gian.</div>
      <div class="hero-top">
        <h1 id="hero-title">AI ở nhà.<br><span>Bạn ở bất cứ đâu.</span></h1>
        <div class="hero-intro"><p>Rời bàn làm việc, không rời mạch ý tưởng. Kết nối các coding agent trên máy tính của bạn vào một không gian — trên web, điện thoại, hay chiếc laptop bên cạnh.</p><div class="hero-actions"><a class="button" href="#install">Bắt đầu với NekoHub <span class="arrow" aria-hidden="true">↓</span></a><a class="text-link" href="https://github.com/meiiie/neko-hub#readme" target="_blank" rel="noopener noreferrer">Xem tài liệu <span aria-hidden="true">↗</span></a></div></div>
      </div>
      <figure class="product-stage" style="margin:0" aria-label="Minh họa giao diện NekoHub trên máy tính và điện thoại, không phải phiên làm việc thật">
        <div class="product" aria-hidden="true">
          <div class="window-bar"><div class="traffic"><i></i><i></i><i></i></div><span>nekohub / workspace</span><span class="preview-label">BẢN MINH HỌA</span></div>
          <div class="product-body">
            <aside class="sidebar"><div class="mini-brand">${cat} NekoHub</div><div class="sidebar-label">MÁY TÍNH CỦA BẠN</div><div class="machine active"><i class="monitor"></i> Studio PC <i class="dot"></i></div><div class="machine"><i class="monitor"></i> MacBook Pro <i class="dot"></i></div><div class="sidebar-label project-label">DỰ ÁN</div><div class="project-row selected"><span class="project-icon">N</span> neko-hub <span style="margin-left:auto">⌄</span></div><div class="session-row selected">Hoàn thiện trang chủ</div><div class="session-row">Review thay đổi mới</div><div class="project-row"><span class="project-icon">W</span> website</div><div class="project-row"><span class="project-icon">A</span> app-mobile</div></aside>
            <div class="chat"><div class="chat-top"><span>neko-hub <span style="padding:0 8px;color:var(--quiet)">/</span> <strong>Hoàn thiện trang chủ</strong></span><span>⌘ K</span></div><div class="chat-content"><div class="chat-user">Tiếp tục phần giao diện nhé. Giữ mọi thứ thật gọn.</div><div class="agent-name"><span class="agent-icon">✳</span> Claude Code</div><p class="chat-answer">Mình đã cập nhật bố cục và tinh chỉnh trải nghiệm trên điện thoại. Các thay đổi đã sẵn sàng để bạn xem lại.</p><div class="activity"><div><span>✓</span> Đọc cấu trúc dự án</div><div><span>✓</span> Cập nhật giao diện responsive</div><div><span>✓</span> Kiểm tra các thay đổi</div></div><div class="diff"><span>2 tệp đã thay đổi</span><em>+48 <span style="color:#c18a8a">−12</span></em></div></div><div class="composer"><div class="composer-placeholder">Tiếp tục cuộc trò chuyện…</div><div class="composer-bottom"><span>＋ &nbsp; Claude Code &nbsp;⌄</span><span>Local permissions &nbsp; <span class="send">↑</span></span></div></div></div>
            <aside class="inspector"><div class="inspector-title">Thông tin phiên &nbsp; ⊞</div><dl><dt>Máy tính</dt><dd><i class="dot"></i> &nbsp; Studio PC</dd><dt>Thư mục làm việc</dt><dd style="font-family:var(--mono);font-size:9px">~/projects/neko-hub</dd><dt>Agent</dt><dd>Claude Code</dd><dt>Thay đổi</dt><dd class="file">▧ &nbsp; src/home.tsx</dd><dd class="file">▧ &nbsp; src/styles.css</dd></dl></aside>
          </div>
        </div>
        <div class="phone" aria-hidden="true"><div class="phone-island"></div><div class="phone-time"><span>9:41</span><span>▥ ▰</span></div><div class="phone-title">NekoHub <span style="float:right">☰</span></div><div class="phone-sub"><i class="dot"></i> &nbsp; Studio PC / neko-hub</div><div class="phone-card"><strong>✳ Claude Code</strong><p>Thay đổi đã sẵn sàng.<br>Bạn muốn xem lại không?</p><div class="phone-approval">Xem thay đổi &nbsp; →</div></div><div class="phone-home"></div></div>
        <figcaption class="preview-caption"><i class="dot" aria-hidden="true"></i> Một mạch làm việc, từ màn hình lớn đến nhỏ. <span>Giao diện minh họa.</span></figcaption>
      </figure>
      <div class="agents" aria-label="Các coding agent được hỗ trợ"><span class="agents-label">LÀM VIỆC CÙNG<br>AGENT BẠN ĐÃ CHỌN</span><span><b class="agent-symbol" aria-hidden="true">◈</b> Antigravity</span><span><b class="agent-symbol" aria-hidden="true">✳</b> Claude Code</span><span><b class="agent-symbol" aria-hidden="true">⌘</b> Codex</span><span><b class="agent-symbol" aria-hidden="true">▣</b> OpenCode</span><span><b class="agent-symbol" aria-hidden="true">⌁</b> Neko Core</span></div>
    </section>
    <section id="overview" class="section container" aria-labelledby="overview-title">
      <div class="eyebrow">01 / Không gian làm việc của bạn</div>
      <div class="section-heading"><h2 id="overview-title">Một nơi để tiếp tục.<br>Không phải bắt đầu lại.</h2><p>Không cần đổi agent yêu thích hay chuyển dự án lên một nền tảng khác. NekoHub kết nối những gì bạn đang dùng.</p></div>
      <div class="features"><article class="feature"><div class="feature-number">[01]</div><h3>Mỗi agent, đúng chỗ của mình.</h3><p>Antigravity cho dự án này, Claude Code cho dự án kia. Quản lý phiên làm việc và chuyển giữa các máy ngay trong một giao diện.</p></article><article class="feature"><div class="feature-number">[02]</div><h3>Máy tính ở nhà. Quyền ở bạn.</h3><p>Agent, mã nguồn và tài khoản AI chạy trên máy của bạn. Dùng mạng nội bộ, hoặc kết nối qua Cloud Relay khi ra ngoài.</p></article><article class="feature"><div class="feature-number">[03]</div><h3>Ít thiết lập. Nhiều khoảng thở.</h3><p>Một binary Rust, một lệnh cài đặt. Dùng trình duyệt hoặc thêm PWA vào màn hình chính, không cần dựng thêm một môi trường làm việc.</p></article></div>
    </section>
    <section id="install" class="section container install" aria-labelledby="install-title">
      <div><div class="eyebrow">02 / Bắt đầu từ máy tính của bạn</div><h2 id="install-title">Mở terminal.<br>Đón Neko về.</h2><p class="install-intro">Cài NekoHub trên máy có coding agent. Sau đó mở đường dẫn được in ra để bắt đầu làm việc.</p><a class="text-link" href="https://github.com/meiiie/neko-hub" target="_blank" rel="noopener noreferrer">Mã nguồn mở, giấy phép MIT <span aria-hidden="true">↗</span></a><br><span class="install-note"><i class="dot" aria-hidden="true"></i> Windows · macOS · Linux</span></div>
      <div class="install-panel"><div class="os-tabs" role="tablist" aria-label="Hệ điều hành"><button type="button" role="tab" aria-selected="true" aria-controls="install-content" id="os-windows" data-os="windows">Windows</button><button type="button" role="tab" aria-selected="false" aria-controls="install-content" id="os-macos" data-os="macos" tabindex="-1">macOS</button><button type="button" role="tab" aria-selected="false" aria-controls="install-content" id="os-linux" data-os="linux" tabindex="-1">Linux</button></div><div class="install-content" id="install-content" role="tabpanel" aria-labelledby="os-windows" tabindex="0"><p class="step-label">1. CHẠY TRONG <span id="shell-name">POWERSHELL</span></p><div class="command-box"><code id="install-command">irm ${safeOrigin}/install.ps1 | iex</code><div class="command-bottom"><span id="os-hint">Windows x64</span><button type="button" class="copy" id="copy-command">Sao chép ↗</button></div></div><div class="step-two"><p class="step-label">2. MỞ NEKOHUB</p><p>Mở Local URL được in trong terminal. Muốn truy cập từ xa? Chạy <code>nekohub login</code> rồi <a class="install-link" href="/app">đăng nhập để kết nối máy</a>.</p></div><div class="download-row"><a id="direct-download" href="/dl/windows">Hoặc tải tệp trực tiếp ↓</a><span id="download-label">.exe / x86_64</span></div></div></div>
    </section>
    <section id="faq" class="section container faq" aria-labelledby="faq-title"><div><div class="eyebrow">03 / Một vài điều cần biết</div><h2 id="faq-title">Trước khi bắt đầu.</h2></div><div><details><summary>Tôi cần cài gì trước NekoHub?</summary><p>Ít nhất một coding agent được hỗ trợ trên máy tính: Antigravity, Claude Code, Codex, OpenCode hoặc Neko Core. NekoHub là nơi điều khiển các agent đó, không thay thế agent hay cung cấp tài khoản AI.</p></details><details><summary>Mã nguồn của tôi có được đưa lên cloud không?</summary><p>Agent, mã nguồn dự án và thông tin đăng nhập AI được giữ trên máy tính của bạn. Khi dùng Cloud Relay, lưu lượng điều khiển và nội dung hiển thị đi qua relay để tới thiết bị của bạn. Bạn có thể dùng mạng nội bộ hoặc tự host relay nếu muốn tự quản lý đường truyền.</p></details><details><summary>Tôi có thể dùng trên điện thoại không?</summary><p>Có. Mở NekoHub bằng trình duyệt trên điện thoại hoặc thêm PWA vào màn hình chính. Máy tính chạy agent cần bật và có kết nối mạng. Dự án cũng có ứng dụng iOS tự cài; đây không phải bản phát hành App Store.</p></details><details><summary>Có cần tài khoản để dùng không?</summary><p>Không cần tài khoản NekoHub khi dùng trực tiếp trong mạng nội bộ. Để truy cập từ xa qua Cloud Relay, đăng nhập vào cổng NekoHub và ghép nối máy tính của bạn. Chi phí và tài khoản của coding agent vẫn do bạn quản lý riêng.</p></details></div></section>
    <section class="closing container" aria-label="Bắt đầu"><div><h2>Công việc đang đợi. Không phải ở bàn.</h2><p>Mang theo mạch ý tưởng. Để NekoHub lo kết nối.</p></div><a class="button" href="#install">Cài NekoHub <span class="arrow" aria-hidden="true">↗</span></a></section>
  </main>
  <footer class="footer container"><div class="footer-brand">${cat}<span>NekoHub <span style="margin-inline:9px">/</span> A little closer to your agents.</span></div><div class="footer-links"><a href="https://github.com/meiiie/neko-hub" target="_blank" rel="noopener noreferrer">GitHub ↗</a><a href="https://github.com/meiiie/neko-hub/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">MIT License</a><a href="/app">Mở NekoHub ↗</a></div></footer>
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
