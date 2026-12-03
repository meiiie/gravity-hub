/** Cinematic blue-hour landscape; all artwork and scripts are first-party assets. */
export const homeStyles = `
:root {
  color-scheme: dark;
  --bg: #111622;
  --panel: #181f30;
  --line: #353c4e;
  --ink: #f4f3f6;
  --body: #c7cbd9;
  --muted: #abb2c6;
  --accent: #d8d9ef;
  --mono: ui-monospace, SFMono-Regular, Consolas, monospace;
  --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
* { box-sizing: border-box; }
html { scroll-behavior: smooth; scroll-padding-top: 28px; }
/* ScrollTrigger restores inline smooth scrolling after refresh. Opt-out wins. */
html[data-motion-off] { scroll-behavior: auto !important; }
html[data-motion-off] *, html[data-motion-off] *::before, html[data-motion-off] *::after { animation: none !important; transition: none !important; }
body { margin: 0; background: var(--bg); color: var(--ink); font-family: var(--sans); -webkit-font-smoothing: antialiased; }
a { color: inherit; text-decoration: none; }
button { font: inherit; cursor: pointer; }
button, a, summary { -webkit-tap-highlight-color: transparent; }
a:focus-visible, button:focus-visible, summary:focus-visible, [tabindex]:focus-visible { outline: 2px solid currentColor; outline-offset: 5px; }
::selection { background: var(--accent); color: var(--bg); }
svg { display: block; }
p { margin: 0; line-height: 1.7; }
h1, h2, h3 { margin: 0; font-weight: 400; }
em { font-style: normal; color: var(--accent); }
.container { width: min(1280px, calc(100% - 112px)); margin-inline: auto; }
.mono { font: 11px/1.7 var(--mono); letter-spacing: 0.6px; }
.dot { display: inline-block; width: 5px; height: 5px; border-radius: 50%; background: var(--accent); flex: none; }
.skip { position: fixed; top: -100px; left: 20px; z-index: 20; padding: 14px; background: var(--ink); color: var(--bg); }
.skip:focus { top: 12px; }
.header { position: absolute; inset: 24px 0 auto; z-index: 5; padding-inline: 20px; }
.nav { width: fit-content; max-width: 100%; margin-inline: auto; display: flex; align-items: center; gap: 34px; padding: 10px 12px 10px 18px; border: 1px solid #d4dbf02b; border-radius: 40px; background: #27344e66; backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); box-shadow: 0 4px 24px #18213715; }
.brand { display: inline-flex; align-items: center; gap: 8px; font-size: 15px; letter-spacing: -0.4px; font-weight: 600; white-space: nowrap; }
.brand svg { width: 27px; height: 27px; }
.nav-links { display: flex; gap: 26px; font-size: 12px; }
.nav-links a { padding-block: 6px; }
.nav-links a:hover, .hero-more:hover { color: #fff; text-decoration: underline; text-underline-offset: 5px; }
.nav-open { display: inline-flex; gap: 16px; align-items: center; padding: 9px 15px; border: 1px solid #d4dbf047; border-radius: 30px; font-size: 12px; white-space: nowrap; background: #14203955; }
.nav-open:hover { background: #d4dbf02b; }
.button { min-height: 50px; display: inline-flex; align-items: center; justify-content: center; gap: 38px; padding: 0 24px; border: 1px solid var(--accent); border-radius: 30px; background: var(--accent); color: var(--bg); font-size: 14px; font-weight: 500; transition: background 0.2s; }
.button svg, .text-link svg { width: 16px; height: 16px; }
.button:hover { background: #eeeefb; }
.button.glass { color: #fff; background: #2632493d; border-color: #e3e7f68c; backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); }
.button.glass:hover { background: #d4dbf029; }
.text-link { display: inline-flex; align-items: center; gap: 14px; font-size: 13px; }
.text-link:hover { text-decoration: underline; text-underline-offset: 4px; }
.hero { height: 100svh; min-height: 780px; max-height: 1200px; display: flex; align-items: end; position: relative; overflow: hidden; isolation: isolate; background: #3b4c68; }
.landscape, .hero-shade, .starlight { position: absolute; inset: 0; z-index: -1; pointer-events: none; }
.landscape { bottom: -8%; }
.landscape img, .galaxy-canvas { width: 100%; height: 100%; display: block; object-fit: cover; object-position: center 46%; }
.galaxy-canvas { position: absolute; inset: 0; pointer-events: none; opacity: 0; }
.galaxy-canvas.is-ready { opacity: 1; }
.hero-shade { background: linear-gradient(180deg, #14213a12 0%, #14213a00 30%, #0b122221 46%, #0b1222a3 66%, #0b1222ed 100%); }
.starlight i { position: absolute; width: 3px; height: 3px; border-radius: 50%; background: #f0e4ff; opacity: 0.35; box-shadow: 0 0 9px 3px #dfd9ff4d; }
.starlight i:nth-child(1) { top: 17%; left: 31%; }
.starlight i:nth-child(2) { top: 26%; left: 72%; }
.starlight i:nth-child(3) { top: 35%; left: 55%; width: 2px; height: 2px; }
.starlight i:nth-child(4) { top: 22%; left: 86%; width: 2px; height: 2px; }
.starlight i:nth-child(5) { top: 38%; left: 18%; width: 2px; height: 2px; }
.hero-content { width: 100%; padding: 0 56px 28px; }
.hero-main { display: grid; grid-template-columns: 1.45fr 1fr; gap: 40px; align-items: end; padding-bottom: 26px; }
.hero-eyebrow { width: fit-content; position: relative; isolation: isolate; font: 10px/1.5 var(--mono); letter-spacing: 1.1px; color: #f2f3ff; margin-bottom: 16px; }
.hero-eyebrow::before { content: ''; position: absolute; inset: -6px -10px; z-index: -1; background: #0b1222b8; filter: blur(8px); border-radius: 8px; }
.hero h1 { font-size: clamp(68px, 7.1vw, 112px); letter-spacing: -5px; line-height: 1.05; }
.hero-subtitle { margin-top: 11px; font-size: clamp(21px, 2.1vw, 32px); letter-spacing: -0.8px; color: #e0e3ed; line-height: 1.4; }
.hero-action { padding-bottom: 5px; }
.hero-bottom { border-top: 1px solid #ced9ee38; display: grid; grid-template-columns: 1.45fr 1fr; gap: 40px; padding-top: 24px; }
.hero-manifesto { font-size: 17px; line-height: 1.5; color: #e7e9f0; letter-spacing: -0.2px; }
.hero-description { max-width: 390px; color: #e0e3ed; font-size: 14px; }
.hero-more { display: inline-flex; gap: 20px; margin-top: 14px; font-size: 12px; }
.hero-meta { display: flex; gap: 24px; justify-content: space-between; align-items: center; margin-top: 36px; color: #c5cbdd; font-size: 11px; line-height: 1.5; }
.hero-meta > span:last-child { font: 10px/1.5 var(--mono); letter-spacing: 0.7px; }
.motion-toggle { border: 0; background: transparent; color: #c5cbdd; padding: 5px 0; font-size: 11px; text-decoration: underline; text-decoration-color: #c5cbdd66; text-underline-offset: 4px; }
.motion-toggle:hover { color: #fff; }
.motion-toggle:disabled { cursor: default; text-decoration: none; }
.agent-strip { border-bottom: 1px solid var(--line); padding: 28px 0; }
.agent-strip .container { display: flex; justify-content: space-between; align-items: center; gap: 28px; }
.agent-strip p { font: 10px/1.6 var(--mono); letter-spacing: 0.7px; color: var(--muted); max-width: 180px; }
.agent-list { display: flex; gap: clamp(20px, 4vw, 64px); flex-wrap: wrap; font-size: 15px; color: var(--body); }
.section { padding-block: 100px; }
.eyebrow { display: flex; align-items: center; gap: 16px; color: var(--muted); font: 10px/1.6 var(--mono); letter-spacing: 1px; text-transform: uppercase; margin-bottom: 30px; }
.eyebrow::before { content: ''; height: 1px; width: 28px; background: currentColor; opacity: 0.7; }
h2 { font-size: clamp(34px, 3.5vw, 50px); line-height: 1.18; letter-spacing: -1.8px; }
h2 em { color: var(--muted); }
.section-head { display: flex; justify-content: space-between; gap: 50px; align-items: end; margin-bottom: 54px; }
.section-head > p { color: var(--body); max-width: 360px; font-size: 14px; }
.feature-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 36px; }
.feature-stack { display: contents; }
.feature-local, .feature-small { min-width: 0; border-top: 1px solid var(--line); padding-top: 24px; }
.feature-number { font: 10px/1.5 var(--mono); color: var(--muted); margin-bottom: 28px; }
h3 { font-size: 21px; letter-spacing: -0.7px; line-height: 1.4; margin-bottom: 14px; }
.feature-text { color: var(--body); font-size: 13px; }
.route-art { display: flex; align-items: center; justify-content: space-between; margin-top: 28px; position: relative; }
.route-art::before { content: ''; position: absolute; height: 1px; background: var(--line); width: 80%; left: 10%; top: 22px; }
.route-node { position: relative; text-align: center; }
.route-icon { display: grid; place-items: center; margin: 0 auto 12px; width: 44px; height: 44px; border: 1px solid var(--line); border-radius: 50%; background: var(--bg); color: var(--accent); }
.route-icon svg { width: 20px; height: 20px; }
.route-node.center .route-icon { background: var(--accent); color: var(--bg); }
.route-node > span { font: 8px/1.4 var(--mono); color: var(--muted); }
.route-label { display: none; }
.tiny-switcher { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 30px; }
.tiny-switcher span { padding: 6px 9px; border: 1px solid var(--line); font: 10px var(--mono); color: var(--body); border-radius: 3px; }
.tiny-switcher span:first-child { color: var(--accent); background: #d8d9ef0d; }
.device-bits { display: flex; gap: 10px; align-items: center; margin-top: 36px; color: var(--accent); }
.device-bits svg { width: 19px; height: 19px; }
.device-bits span { height: 1px; width: 32px; background: var(--line); }
.feature-aside { margin-top: 36px; padding-top: 18px; border-top: 1px solid var(--line); display: flex; justify-content: space-between; gap: 30px; color: var(--muted); font: 9px/1.7 var(--mono); }
.install-wrap { padding-block: 100px; background: #1c2333; border-block: 1px solid var(--line); }
.install-wrap > .container { display: grid; grid-template-columns: 1fr 1fr; gap: 90px; align-items: center; }
.install-intro { margin: 28px 0 24px; color: var(--body); font-size: 14px; max-width: 335px; }
.install-checks { display: flex; gap: 18px; margin-top: 24px; font: 10px/1.6 var(--mono); color: var(--muted); }
.install-checks span::before { content: '✓ '; }
.install-panel { min-width: 0; border: 1px solid #57627a; border-radius: 8px; background: #111622; box-shadow: 0 24px 60px #070c182b; overflow: hidden; }
.terminal-bar { display: flex; justify-content: space-between; align-items: center; padding: 16px 20px; border-bottom: 1px solid var(--line); color: var(--muted); font: 9px/1.6 var(--mono); }
.terminal-bar .dot { margin-right: 8px; }
.os-tabs { display: flex; gap: 8px; padding: 20px 20px 0; }
.os-tabs button { border: 1px solid transparent; border-radius: 4px; background: transparent; color: var(--body); padding: 10px 16px; font-size: 12px; }
.os-tabs button[aria-selected="true"] { color: var(--ink); border-color: #6e7892; background: #30394f; }
.os-tabs button:hover { background: #30394f; }
.install-content { padding: 22px 20px 18px; }
.step-label { color: var(--muted); font: 9px/1.6 var(--mono); letter-spacing: 0.7px; margin-bottom: 12px; }
.command-box { padding: 17px; border: 1px solid var(--line); background: #0c101a; border-radius: 3px; }
.command-box > code { display: block; overflow-wrap: anywhere; color: #dde0f3; font: 11px/1.9 var(--mono); user-select: all; }
.command-box > code::before { content: '$ '; color: var(--muted); user-select: none; }
.command-bottom { margin-top: 18px; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.command-bottom > span { color: var(--muted); font: 9px var(--mono); }
.copy { padding: 10px 12px; border: 1px solid #56617b; border-radius: 3px; color: var(--accent); background: #252e43; font: 10px var(--mono); }
.copy:hover { background: #343f59; }
.step-two { margin-top: 24px; padding-top: 20px; border-top: 1px solid var(--line); }
.step-two > p:last-child { font-size: 12px; color: var(--body); }
.step-two code { font: 11px var(--mono); color: var(--accent); }
.install-link, .download-row a { text-decoration: underline; text-underline-offset: 3px; }
.download-row { display: flex; justify-content: space-between; align-items: center; gap: 15px; margin-top: 24px; color: var(--muted); font-size: 10px; }
.download-row > span { font: 9px var(--mono); text-align: right; }
.faq { display: grid; grid-template-columns: 0.9fr 1.3fr; gap: 90px; }
.faq-intro { color: var(--body); font-size: 13px; max-width: 240px; margin-top: 25px; }
details { border-top: 1px solid var(--line); }
details:last-child { border-bottom: 1px solid var(--line); }
summary { list-style: none; display: flex; gap: 20px; justify-content: space-between; align-items: center; padding: 22px 0; font-size: 14px; cursor: pointer; }
summary::-webkit-details-marker { display: none; }
summary::after { content: '+'; color: var(--accent); font-size: 21px; font-weight: 300; flex: none; }
details[open] summary::after { content: '−'; }
details > p { padding: 0 36px 24px 0; color: var(--body); font-size: 13px; }
.closing { padding-block: 68px; border-top: 1px solid var(--line); display: flex; justify-content: space-between; align-items: end; gap: 30px; }
.closing h2 { font-size: clamp(36px, 4vw, 56px); }
.closing p { margin-top: 20px; color: var(--body); font-size: 13px; }
.closing-end { display: flex; flex-direction: column; align-items: center; gap: 15px; }
.closing-end .mono { font-size: 9px; color: var(--muted); }
.footer { border-top: 1px solid var(--line); padding-block: 26px; display: flex; align-items: center; justify-content: space-between; gap: 24px; font-size: 10px; color: var(--muted); }
.footer-brand { display: flex; gap: 10px; align-items: center; }
.footer-brand svg { width: 24px; height: 24px; }
.footer-links { display: flex; gap: 24px; }
.footer a:hover { color: var(--ink); }
.toast { position: fixed; z-index: 20; left: 50%; bottom: 24px; transform: translate(-50%, 15px); max-width: calc(100vw - 32px); width: max-content; padding: 15px 20px; background: var(--accent); color: var(--bg); box-shadow: 0 8px 32px #0005; border-radius: 6px; font-size: 13px; opacity: 0; visibility: hidden; transition: opacity 0.2s, transform 0.2s; }
.toast.visible { opacity: 1; visibility: visible; transform: translate(-50%, 0); }
@media (min-width: 1800px) {
  .hero-content { max-width: 1680px; margin-inline: auto; }
}
@media (max-width: 1100px) {
  .container { width: calc(100% - 72px); }
  .hero-content { padding-inline: 36px; }
  .hero-main, .hero-bottom { grid-template-columns: 1.25fr 1fr; gap: 30px; }
  .hero-subtitle { font-size: 24px; }
  .feature-grid { gap: 24px; }
  .install-wrap > .container, .faq { gap: 50px; }
  .agent-list { gap: 28px; font-size: 13px; }
}
@media (max-width: 900px) {
  .hero { min-height: 850px; }
  .hero-main, .hero-bottom { grid-template-columns: 1.2fr 1fr; }
  .hero h1 { font-size: 80px; }
  .hero-subtitle { font-size: 22px; max-width: 340px; }
  .hero-description { font-size: 13px; }
  .hero-manifesto { font-size: 16px; }
  .nav { gap: 20px; }
  .nav-links { gap: 20px; }
  .hero-eyebrow { font-size: 10px; }
  .agent-strip .container { flex-direction: column; gap: 18px; align-items: start; }
  .agent-strip p { max-width: none; }
  .agent-list { justify-content: space-between; width: 100%; }
  .section-head { gap: 36px; }
  .section-head > p { max-width: 260px; }
  h2 { font-size: 36px; }
  .feature-grid { grid-template-columns: 1fr; }
  .feature-local { display: grid; grid-template-columns: 1fr 1fr; gap: 44px; }
  .feature-small { padding-block: 24px 0; }
  .feature-number { margin-bottom: 18px; }
  .tiny-switcher, .device-bits { margin-top: 22px; }
  .install-wrap > .container { gap: 36px; grid-template-columns: 0.9fr 1.1fr; }
  .os-tabs { gap: 2px; }
  .os-tabs button { padding-inline: 11px; }
  .install-checks { flex-wrap: wrap; gap: 8px 16px; }
  .faq { gap: 50px; grid-template-columns: 0.9fr 1.2fr; }
}
@media (max-width: 650px) {
  .container { width: calc(100% - 40px); }
  .header { inset-block-start: 18px; padding-inline: 16px; }
  .nav { width: 100%; justify-content: space-between; gap: 12px; padding: 8px 8px 8px 13px; }
  .brand { font-size: 14px; }
  .brand svg { width: 25px; height: 25px; }
  .nav-links { display: none; }
  .nav-open { padding: 9px 12px; font-size: 11px; }
  .hero { height: 100svh; min-height: 820px; max-height: none; background: #0b1222; }
  .landscape { bottom: 24%; -webkit-mask-image: linear-gradient(#000 80%, transparent 100%); mask-image: linear-gradient(#000 80%, transparent 100%); }
  .landscape img, .galaxy-canvas { object-position: 50% 35%; }
  .hero-shade { background: linear-gradient(180deg, #14213a0d 0%, #14213a00 27%, #0b12224d 43%, #0b1222d9 67%, #0b1222fa 100%); }
  .hero-content { padding: 0 20px 22px; }
  .hero-main { display: block; padding-bottom: 23px; }
  .hero-eyebrow { margin-bottom: 14px; font-size: 10px; }
  .hero h1 { font-size: 70px; letter-spacing: -3.8px; }
  .hero-subtitle { font-size: 22px; max-width: 310px; letter-spacing: -0.6px; margin-top: 10px; }
  .hero-action { margin-top: 24px; padding: 0; }
  .button { min-height: 46px; padding-inline: 20px; font-size: 13px; gap: 30px; }
  .hero-bottom { grid-template-columns: 1fr; gap: 14px; padding-top: 22px; }
  .hero-manifesto { display: none; }
  .hero-description { max-width: 330px; font-size: 13px; }
  .hero-more { margin-top: 10px; font-size: 11px; }
  .hero-meta { display: grid; grid-template-columns: 1fr auto; gap: 12px; margin-top: 26px; font-size: 10px; }
  .hero-meta > span:last-child { display: none; }
  .motion-toggle { font-size: 10px; }
  .agent-strip { padding-block: 24px; }
  .agent-strip .container { gap: 18px; }
  .agent-strip p { font-size: 9px; }
  .agent-list { justify-content: start; gap: 15px 25px; font-size: 13px; }
  .section, .install-wrap { padding-block: 64px; }
  .eyebrow { font-size: 9px; margin-bottom: 24px; }
  h2 { font-size: 34px; letter-spacing: -1.3px; }
  .section-head { display: block; margin-bottom: 36px; }
  .section-head > p { max-width: 340px; margin-top: 24px; font-size: 13px; }
  .feature-grid { gap: 28px; }
  .feature-local { display: block; }
  .feature-small { padding-top: 24px; }
  h3 { font-size: 22px; }
  .feature-text { font-size: 13px; }
  .route-art { max-width: 330px; margin-top: 28px; }
  .route-node > span { font-size: 9px; }
  .feature-aside { display: block; font-size: 9px; }
  .feature-aside > span { display: block; }
  .feature-aside > span:last-child { margin-top: 9px; }
  .install-wrap > .container { grid-template-columns: 1fr; gap: 36px; }
  .install-intro { margin-block: 24px; }
  .install-checks { margin-top: 20px; }
  .terminal-bar { padding: 15px; }
  .os-tabs { padding: 17px 15px 0; }
  .os-tabs button { font-size: 12px; padding-inline: 15px; }
  .install-content { padding: 20px 15px 17px; }
  .command-box { padding: 14px; }
  .command-box > code { font-size: 10px; }
  .download-row { gap: 8px; font-size: 9px; }
  .download-row > span { font-size: 8px; }
  .faq { grid-template-columns: 1fr; gap: 34px; }
  .faq-intro { max-width: 280px; margin-top: 20px; }
  summary { padding-block: 21px; font-size: 13px; }
  details > p { padding-right: 20px; font-size: 13px; }
  .closing { flex-direction: column; align-items: start; padding-block: 46px; gap: 28px; }
  .closing h2 { font-size: 42px; }
  .closing-end { align-items: start; }
  .closing-end .mono { margin-left: 12px; }
  .footer { align-items: start; flex-direction: column; gap: 22px; padding-block: 25px; font-size: 9px; }
  .footer-links { gap: 22px; }
}
@media (max-width: 370px) {
  .hero { min-height: 800px; }
  .hero h1 { font-size: 62px; }
  .hero-subtitle { font-size: 20px; max-width: 260px; }
  .hero-eyebrow { font-size: 9px; letter-spacing: 0.9px; }
  .hero-description { font-size: 12px; }
  .hero-meta { font-size: 9px; gap: 8px; }
  .motion-toggle { font-size: 9px; }
  .brand { gap: 6px; font-size: 13px; }
  h2 { font-size: 31px; }
  .os-tabs button { padding-inline: 12px; }
}
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto !important; }
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`;
