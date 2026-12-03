/** Neko's after-hours workbench: warm paper, forest ink and copper. */
export const homeStyles = `
@font-face { font-family: Bricolage; src: url('/home-assets/bricolage-vietnamese.woff2') format('woff2'); font-style: normal; font-weight: 200 800; font-stretch: 75% 100%; font-display: swap; }
:root {
  color-scheme: light;
  --bg: #f1ecdf;
  --paper: #faf6eb;
  --ink: #263b2f;
  --body: #425343;
  --muted: #566450;
  --line: #c5c8b5;
  --accent: #ac4428;
  --mono: ui-monospace, SFMono-Regular, Consolas, monospace;
  --sans: Bricolage, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
* { box-sizing: border-box; }
html { scroll-behavior: smooth; scroll-padding-top: 28px; }
/* ScrollTrigger may restore inline smooth scrolling; explicit opt-out wins. */
html[data-motion-off] { scroll-behavior: auto !important; }
html[data-motion-off] *, html[data-motion-off] *::before, html[data-motion-off] *::after { animation: none !important; transition: none !important; }
body { margin: 0; background: var(--bg); color: var(--ink); font-family: var(--sans); -webkit-font-smoothing: antialiased; }
a { color: inherit; text-decoration: none; }
button { font: inherit; cursor: pointer; }
button, a, summary { -webkit-tap-highlight-color: transparent; }
a:focus-visible, button:focus-visible, summary:focus-visible, [tabindex]:focus-visible { outline: 2px solid currentColor; outline-offset: 5px; }
::selection { background: #d9a57e; color: #172c22; }
svg { display: block; }
p { margin: 0; line-height: 1.65; }
h1, h2, h3 { margin: 0; }
em { font-family: Georgia, "Times New Roman", serif; font-style: italic; font-weight: 400; }
.container { width: min(1280px, calc(100% - 112px)); margin-inline: auto; }
.mono { font: 11px/1.7 var(--mono); letter-spacing: .5px; }
.dot { width: 5px; height: 5px; display: inline-block; background: currentColor; border-radius: 50%; flex: none; }
.skip { position: fixed; top: -100px; left: 20px; z-index: 20; padding: 14px; background: var(--ink); color: var(--paper); }
.skip:focus { top: 12px; }
.header { padding-inline: 56px; }
.nav { width: min(1280px, 100%); margin: auto; min-height: 94px; border-bottom: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between; gap: 35px; }
.brand { display: inline-flex; align-items: center; gap: 10px; font-size: 24px; letter-spacing: -1px; font-weight: 750; white-space: nowrap; }
.brand svg { width: 36px; height: 36px; }
.nav-links { display: flex; gap: 34px; font-size: 14px; }
.nav-links a { padding-block: 12px; }
.nav-links a:hover, .hero-more:hover, .text-link:hover, .footer a:hover { color: var(--accent); }
.nav-open { display: inline-flex; align-items: center; justify-content: center; gap: 22px; padding: 11px 17px; border: 1px solid var(--ink); border-radius: 4px; font-size: 13px; font-weight: 550; white-space: nowrap; }
.nav-open:hover { background: var(--ink); color: var(--paper); }
.button { display: inline-flex; min-height: 54px; align-items: center; justify-content: space-between; gap: 30px; padding: 0 23px; border: 1px solid var(--ink); border-radius: 4px; background: var(--ink); color: var(--paper); font-size: 15px; font-weight: 550; transition: background .2s; }
.button svg, .text-link svg { width: 18px; height: 18px; flex: none; }
.button:hover { background: var(--accent); border-color: var(--accent); }
.hero { position: relative; }
.hero-inner { padding-block: 62px 38px; display: grid; grid-template-columns: 1fr 1.08fr; gap: 66px; align-items: center; }
.hero-eyebrow { font: 10px/1.6 var(--mono); letter-spacing: .7px; display: flex; align-items: center; gap: 11px; margin-bottom: 26px; color: var(--muted); }
.little-star { color: var(--accent); font-size: 23px; line-height: 1; }
.hero h1 { font-size: clamp(64px, 7vw, 104px); line-height: 1.07; letter-spacing: -.035em; word-spacing: .08em; font-weight: 650; font-variation-settings: "wdth" 87, "opsz" 96; }
.hero h1 em { color: var(--accent); font-size: 1.025em; letter-spacing: -5px; }
.hero-description { max-width: 370px; margin-top: 28px; font-size: 17px; line-height: 1.75; color: var(--body); }
.hero-actions { display: flex; align-items: center; gap: 24px; margin-top: 30px; flex-wrap: wrap; }
.hero-more { font-size: 13px; border-bottom: 1px solid #7c886c; padding-block: 7px; white-space: nowrap; }
.hero-more span { padding-left: 14px; }
.hero-note { display: flex; align-items: center; gap: 8px; font-size: 11px; color: var(--muted); margin-top: 22px; }
.workbench { margin: 0; min-width: 0; position: relative; padding-top: 10px; }
.scene { transform: rotate(1.8deg); transform-origin: center; position: relative; border-radius: 10px; box-shadow: 8px 10px 0 #d6d7c3; }
.scene svg { width: 100%; height: auto; border-radius: 10px; }
.workbench figcaption { margin-top: 28px; display: flex; justify-content: space-between; gap: 20px; color: var(--muted); font: 10px/1.6 var(--mono); letter-spacing: .5px; }
.hero-foot { padding-block: 22px 24px; border-bottom: 1px solid var(--line); display: flex; justify-content: space-between; gap: 20px; color: var(--muted); font: 10px/1.6 var(--mono); }
.hero-foot > span:last-child { font-size: 9px; letter-spacing: .4px; }
.motion-toggle { background: none; border: 0; border-bottom: 1px dotted currentColor; padding: 0; color: var(--muted); font: 10px/1.6 var(--mono); }
.motion-toggle[hidden] { display: none; }
.motion-toggle:disabled { cursor: default; }
.agent-strip { padding-block: 30px; }
.agent-strip .container { display: flex; align-items: center; gap: 50px; }
.agent-strip p { max-width: 150px; color: var(--muted); font: 9px/1.7 var(--mono); letter-spacing: .6px; }
.agent-list { display: flex; flex: 1; align-items: center; justify-content: space-between; gap: 26px; flex-wrap: wrap; font-size: 16px; font-weight: 600; }
.agent-list span { white-space: nowrap; }
.section { padding-block: 100px; }
.eyebrow { display: flex; gap: 14px; align-items: center; margin-bottom: 30px; font: 10px/1.6 var(--mono); letter-spacing: .6px; color: var(--muted); }
.eyebrow::before { content: ''; width: 26px; height: 1px; background: currentColor; }
h2 { font-size: clamp(42px, 4.6vw, 66px); line-height: 1.12; font-weight: 600; letter-spacing: -2.5px; word-spacing: .04em; }
h2 em { letter-spacing: -1.5px; }
.section-head { display: flex; justify-content: space-between; align-items: end; gap: 70px; margin-bottom: 50px; }
.section-head > p { max-width: 300px; font-size: 15px; color: var(--body); }
.overview { --body: #cbd3be; --muted: #b7c5aa; --line: #5c7158; color: var(--bg); background: #263d30; }
.overview .eyebrow { color: #e3bc8b; }
.overview h2 em { color: #e3bc8b; }
.feature-local { display: grid; grid-template-columns: 1fr 1fr; gap: 80px; padding-block: 35px 42px; border-top: 1px solid var(--line); }
.feature-number { font: 10px/1.6 var(--mono); color: var(--muted); letter-spacing: .4px; margin-bottom: 22px; }
h3 { font-size: 28px; font-weight: 500; letter-spacing: -.6px; line-height: 1.25; }
.feature-text { margin-top: 18px; max-width: 450px; font-size: 15px; line-height: 1.75; color: var(--body); }
.route-art { display: flex; justify-content: space-between; gap: 12px; position: relative; margin-top: 16px; }
.route-art::before { content: ''; position: absolute; top: 29px; left: 25px; right: 25px; border-top: 1px dashed #90a17e; }
.route-node { position: relative; display: flex; flex-direction: column; align-items: center; gap: 17px; }
.route-icon { width: 59px; height: 59px; display: grid; place-items: center; background: #263d30; border: 1px solid #90a17e; border-radius: 50%; }
.route-icon svg { width: 24px; height: 24px; }
.route-node.center .route-icon { background: #e3bc8b; border-color: #e3bc8b; color: #263d30; }
.route-node > span { font: 9px var(--mono); color: var(--muted); }
.route-label { display: flex; justify-content: space-between; gap: 14px; margin-top: 27px; font: 8px/1.7 var(--mono); color: var(--muted); }
.feature-stack { display: grid; grid-template-columns: 1fr 1fr; gap: 80px; border-top: 1px solid var(--line); padding-top: 35px; }
.feature-small { min-width: 0; }
.tiny-switcher { display: flex; gap: 9px; flex-wrap: wrap; margin-top: 25px; }
.tiny-switcher span { font: 10px var(--mono); color: var(--body); border: 1px solid var(--line); padding: 9px 11px; border-radius: 3px; }
.tiny-switcher span:first-child { color: #e8c18e; }
.device-bits { display: flex; align-items: center; gap: 16px; margin-top: 28px; }
.device-bits svg { width: 20px; height: 20px; }
.device-bits span { width: 32px; border-top: 1px solid var(--line); }
.feature-aside { border-top: 1px solid var(--line); margin-top: 42px; padding-top: 22px; display: flex; justify-content: space-between; gap: 24px; color: var(--muted); font: 9px/1.7 var(--mono); }
.install-wrap { padding-block: 110px; background: #e9dfca; border-bottom: 1px solid var(--line); }
.install-wrap > .container { display: grid; grid-template-columns: 1fr 1.08fr; gap: 90px; align-items: center; }
.install-wrap h2 { font-size: 56px; }
.install-intro { max-width: 340px; color: var(--body); margin-block: 28px; font-size: 15px; }
.text-link { display: inline-flex; align-items: center; gap: 17px; font-size: 14px; border-bottom: 1px solid #859077; padding-bottom: 7px; }
.install-checks { display: flex; flex-wrap: wrap; gap: 22px; margin-top: 27px; color: var(--muted); font: 10px/1.7 var(--mono); }
.install-checks span::before { content: '↗'; margin-right: 7px; }
.install-panel { background: var(--paper); border: 1px solid var(--ink); border-radius: 5px; box-shadow: 7px 7px 0 #52644b; min-width: 0; }
.terminal-bar { padding: 17px 21px; border-bottom: 1px solid #bac2ac; display: flex; align-items: center; justify-content: space-between; font: 9px/1.5 var(--mono); letter-spacing: .4px; color: var(--muted); }
.terminal-bar > span:first-child { display: flex; align-items: center; gap: 9px; }
.os-tabs { display: flex; gap: 6px; padding: 22px 22px 0; }
.os-tabs button { background: transparent; color: var(--muted); border: 1px solid transparent; border-radius: 3px; padding: 10px 17px; font-size: 13px; }
.os-tabs button[aria-selected="true"] { background: #e8bc89; border-color: #ac8b61; color: #253b2e; }
.os-tabs button:hover { border-color: #849375; }
.install-content { padding: 27px 22px 23px; }
.step-label { font: 9px/1.6 var(--mono); letter-spacing: .4px; color: var(--muted); }
.command-box { background: #ece6d7; border: 1px solid #b3bba5; border-radius: 3px; margin-top: 14px; padding: 18px; }
.command-box > code { display: block; color: #8f3c25; font: 11px/1.9 var(--mono); overflow-wrap: anywhere; }
.command-box > code::before { content: '$ '; color: var(--muted); }
.command-bottom { display: flex; align-items: center; justify-content: space-between; gap: 15px; margin-top: 19px; }
.command-bottom > span { color: var(--muted); font: 9px var(--mono); }
.copy { padding: 8px 12px; background: var(--ink); border: 1px solid var(--ink); border-radius: 3px; color: var(--paper); font: 10px var(--mono); }
.copy:hover { background: var(--accent); border-color: var(--accent); }
.step-two { border-top: 1px solid #bac2ac; margin-top: 24px; padding-top: 21px; }
.step-two > p:last-child { margin-top: 11px; color: var(--body); font-size: 13px; line-height: 1.8; }
.step-two code { font: 11px var(--mono); color: var(--ink); }
.install-link, .download-row a { text-decoration: underline; text-underline-offset: 4px; }
.download-row { display: flex; justify-content: space-between; align-items: center; gap: 15px; margin-top: 24px; color: var(--muted); font-size: 11px; }
.download-row > span { font: 9px var(--mono); text-align: right; }
.faq { display: grid; grid-template-columns: 1fr 1.2fr; gap: 110px; }
.faq-intro { color: var(--body); font-size: 15px; max-width: 270px; margin-top: 26px; }
details { border-top: 1px solid #99a58c; }
details:last-child { border-bottom: 1px solid #99a58c; }
summary { list-style: none; display: flex; gap: 22px; justify-content: space-between; align-items: center; padding: 25px 0; font-size: 16px; cursor: pointer; }
summary::-webkit-details-marker { display: none; }
summary::after { content: '+'; color: var(--accent); font-size: 24px; font-weight: 400; flex: none; }
details[open] summary::after { content: '−'; }
details > p { padding: 0 35px 25px 0; color: var(--body); font-size: 14px; line-height: 1.8; }
.closing { background: #ce8057; padding-block: 72px; }
.closing > .container { display: flex; align-items: end; justify-content: space-between; gap: 40px; }
.closing-kicker { font: 10px/1.7 var(--mono); letter-spacing: .6px; margin-bottom: 24px; color: #16281d; }
.closing h2 { font-size: clamp(62px, 7vw, 100px); letter-spacing: -4px; line-height: 1.04; }
.closing h2 em { letter-spacing: -3px; }
.closing-end { display: flex; flex-direction: column; gap: 19px; align-items: center; padding-bottom: 5px; }
.closing-end .button { min-width: 235px; }
.closing-end .button:hover { background: #384d38; border-color: #384d38; }
.closing-end .mono { font-size: 10px; color: #16281d; }
.footer { padding-block: 30px; display: flex; align-items: center; justify-content: space-between; gap: 28px; font-size: 11px; color: var(--muted); }
.footer-brand { display: flex; align-items: center; gap: 10px; }
.footer-brand svg { width: 26px; height: 26px; }
.footer-links { display: flex; gap: 25px; }
.toast { position: fixed; z-index: 20; left: 50%; bottom: 24px; transform: translate(-50%, 15px); max-width: calc(100vw - 32px); width: max-content; padding: 15px 20px; background: var(--ink); color: var(--paper); box-shadow: 0 8px 30px #263b2f33; border-radius: 4px; font-size: 14px; opacity: 0; visibility: hidden; transition: opacity .2s, transform .2s; }
.toast.visible { opacity: 1; visibility: visible; transform: translate(-50%, 0); }
@media (max-width: 1150px) {
  .container { width: calc(100% - 80px); }
  .header { padding-inline: 40px; }
  .hero-inner { gap: 40px; }
  .hero h1 { font-size: 80px; }
  .hero h1 em { letter-spacing: -4px; }
  .hero-actions { gap: 15px 20px; }
  .hero-description { font-size: 16px; }
  .hero-foot > span:last-child { max-width: 210px; text-align: right; }
  .install-wrap > .container { gap: 55px; }
  .install-wrap h2 { font-size: 48px; }
  .feature-local, .feature-stack { gap: 55px; }
  .faq { gap: 65px; }
}
@media (max-width: 900px) {
  .nav { min-height: 84px; gap: 22px; }
  .nav-links { gap: 20px; font-size: 13px; }
  .brand { font-size: 22px; }
  .brand svg { width: 31px; height: 31px; }
  .hero-inner { grid-template-columns: 1fr 1fr; gap: 34px; padding-top: 45px; }
  .hero h1 { font-size: 64px; }
  .hero h1 em { letter-spacing: -3px; }
  .hero-eyebrow { font-size: 8px; gap: 8px; margin-bottom: 22px; }
  .hero-description { font-size: 15px; margin-top: 24px; }
  .hero-actions { margin-top: 25px; gap: 14px; }
  .hero-note { font-size: 10px; max-width: 240px; }
  .button { min-height: 50px; font-size: 14px; padding-inline: 19px; }
  .workbench figcaption { font-size: 9px; gap: 12px; }
  .scene-fine { display: none; }
  .scene-screen-label { font-size: 18px; }
  .scene-phone-label { font-size: 18px; }
  .hero-foot { font-size: 9px; }
  .agent-strip .container { gap: 28px; }
  .agent-list { font-size: 13px; gap: 16px 24px; justify-content: start; }
  .section, .install-wrap { padding-block: 80px; }
  h2 { font-size: 45px; }
  .section-head { gap: 45px; }
  .section-head > p { max-width: 235px; font-size: 14px; }
  .feature-local, .feature-stack { gap: 35px; }
  h3 { font-size: 25px; }
  .feature-text { font-size: 14px; }
  .route-label { font-size: 7px; }
  .route-node > span { font-size: 8px; }
  .install-wrap > .container { gap: 32px; grid-template-columns: 1fr 1.12fr; }
  .install-wrap h2 { font-size: clamp(32px, 4.7vw, 40px); }
  .install-intro { font-size: 14px; }
  .os-tabs button { padding-inline: 12px; }
  .faq { gap: 45px; grid-template-columns: .9fr 1.1fr; }
  .faq h2 { font-size: 42px; }
  summary { font-size: 14px; }
  .closing h2 { font-size: 70px; }
}
@media (max-width: 650px) {
  .container { width: calc(100% - 40px); }
  .header { padding-inline: 20px; }
  .nav { min-height: 77px; gap: 16px; }
  .brand { font-size: 23px; gap: 8px; }
  .brand svg { width: 31px; height: 31px; }
  .nav-links { display: none; }
  .nav-open { font-size: 12px; padding: 10px 12px; gap: 15px; }
  .hero-inner { display: flex; flex-direction: column; align-items: stretch; gap: 39px; padding-block: 38px 28px; }
  .hero-eyebrow { font-size: 9px; margin-bottom: 22px; letter-spacing: .4px; }
  .little-star { font-size: 21px; }
  .hero h1 { font-size: clamp(58px, 16vw, 82px); }
  .hero h1 em { letter-spacing: -3px; }
  .hero-description { max-width: 350px; font-size: 16px; line-height: 1.7; margin-top: 24px; }
  .hero-actions { gap: 14px 20px; margin-top: 26px; }
  .hero-more { font-size: 12px; }
  .hero-more span { padding-left: 8px; }
  .hero-note { max-width: none; font-size: 10px; margin-top: 20px; }
  .workbench { padding-inline: 2px 7px; padding-top: 0; }
  .scene { transform: rotate(1.3deg); box-shadow: 5px 6px 0 #d6d7c3; }
  .workbench figcaption { font-size: 9px; margin-top: 20px; gap: 14px; }
  .workbench figcaption > span:first-child { max-width: 235px; }
  .hero-foot { padding-block: 18px; font-size: 9px; align-items: center; gap: 15px; }
  .hero-foot > span:last-child { display: none; }
  .motion-toggle { font-size: 9px; white-space: nowrap; }
  .agent-strip { padding-block: 25px; }
  .agent-strip .container { align-items: start; flex-direction: column; gap: 16px; }
  .agent-strip p { max-width: none; font-size: 8px; }
  .agent-list { gap: 14px 23px; font-size: 14px; }
  .section, .install-wrap { padding-block: 64px; }
  .eyebrow { font-size: 9px; margin-bottom: 25px; }
  h2 { font-size: 43px; letter-spacing: -1.8px; }
  .section-head { display: block; margin-bottom: 33px; }
  .section-head > p { margin-top: 24px; max-width: 340px; font-size: 15px; }
  .feature-local { display: block; padding-block: 28px 30px; }
  .feature-number { font-size: 9px; margin-bottom: 17px; }
  h3 { font-size: 26px; }
  .feature-text { margin-top: 15px; font-size: 14px; }
  .route-art { margin-top: 30px; }
  .route-node > span { font-size: 8px; }
  .route-label { font-size: 7px; margin-top: 22px; }
  .feature-stack { display: block; padding-top: 0; border: 0; }
  .feature-small { padding-block: 28px; border-top: 1px solid var(--line); }
  .feature-small:last-child { padding-bottom: 0; }
  .feature-aside { display: block; font-size: 8px; margin-top: 30px; }
  .feature-aside > span { display: block; }
  .feature-aside > span:last-child { margin-top: 10px; }
  .install-wrap > .container { grid-template-columns: 1fr; gap: 36px; padding-right: 5px; }
  .install-wrap h2 { font-size: 44px; }
  .install-intro { font-size: 15px; margin-block: 25px; }
  .install-checks { margin-top: 21px; font-size: 9px; gap: 17px; }
  .terminal-bar { padding: 16px; font-size: 8px; }
  .os-tabs { padding: 19px 15px 0; gap: 5px; }
  .os-tabs button { padding: 9px 14px; font-size: 13px; }
  .install-content { padding: 22px 15px 21px; }
  .command-box { padding: 15px; }
  .command-box > code { font-size: 10px; }
  .download-row { font-size: 10px; gap: 10px; }
  .download-row > span { font-size: 8px; }
  .faq { grid-template-columns: 1fr; gap: 35px; }
  .faq h2 { font-size: 45px; }
  .faq-intro { font-size: 15px; max-width: 300px; margin-top: 23px; }
  summary { padding-block: 23px; font-size: 15px; }
  details > p { font-size: 14px; padding-right: 12px; }
  .closing { padding-block: 54px; }
  .closing > .container { flex-direction: column; align-items: start; gap: 33px; }
  .closing-kicker { font-size: 9px; max-width: 270px; margin-bottom: 23px; }
  .closing h2 { font-size: 65px; letter-spacing: -3px; }
  .closing-end { align-items: start; gap: 16px; }
  .closing-end .button { min-width: 225px; }
  .closing-end .mono { font-size: 9px; padding-left: 12px; }
  .footer { align-items: start; flex-direction: column; gap: 23px; padding-block: 27px; font-size: 10px; }
  .footer-links { gap: 23px; }
}
@media (max-width: 370px) {
  .brand { font-size: 21px; gap: 7px; }
  .brand svg { width: 28px; height: 28px; }
  .nav-open { gap: 10px; padding-inline: 11px; font-size: 11px; }
  .hero h1 { font-size: 54px; }
  .hero h1 em { letter-spacing: -2.8px; }
  .hero-eyebrow { font-size: 8px; gap: 8px; letter-spacing: .2px; }
  .hero-description { font-size: 15px; }
  .hero-actions { gap: 11px 18px; }
  .hero-note { font-size: 9px; }
  .hero-foot { font-size: 9px; }
  .motion-toggle { font-size: 9px; }
  h2, .install-wrap h2 { font-size: 38px; }
  .faq h2 { font-size: 41px; }
  h3 { font-size: 24px; }
  .route-label { font-size: 6.5px; }
  .route-node > span { font-size: 7px; }
  .os-tabs button { padding-inline: 12px; }
  .download-row { font-size: 9px; }
  .download-row > span { font-size: 7px; }
  .closing h2 { font-size: 52px; word-spacing: 0; }
}
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto !important; }
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`;
