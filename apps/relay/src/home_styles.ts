/** AQUA SPLASH: an ivory cat, turquoise meadows and a white spiral sky. */
export const homeStyles = `
@font-face {
  font-family: Bricolage;
  src: url('/home-assets/bricolage-vietnamese.woff2') format('woff2');
  font-style: normal; font-weight: 200 800; font-stretch: 75% 100%; font-display: swap;
}
:root {
  color-scheme: light; --bg: #f6fffd; --ink: #064b59; --body: #365f65; --muted: #4a6c72;
  --line: #c9e4df; --accent: #087e86; --aqua: #b4ffed; --mono: ui-monospace, SFMono-Regular, Consolas, monospace;
  --sans: Bricolage, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
* { box-sizing: border-box; }
html { scroll-behavior: smooth; scroll-padding-top: 28px; }
html[data-motion-off] { scroll-behavior: auto !important; }
html[data-motion-off] *, html[data-motion-off] *::before, html[data-motion-off] *::after { animation: none !important; transition: none !important; }
body { margin: 0; background: var(--bg); color: var(--ink); font-family: var(--sans); -webkit-font-smoothing: antialiased; }
a { color: inherit; text-decoration: none; }
button { font: inherit; cursor: pointer; }
button, a, summary { -webkit-tap-highlight-color: transparent; }
a:focus-visible, button:focus-visible, summary:focus-visible, [tabindex]:focus-visible { outline: 2px solid currentColor; outline-offset: 5px; }
::selection { background: #b4ffed; color: #064b59; }
svg { display: block; }
p { margin: 0; line-height: 1.7; }
h1, h2, h3 { margin: 0; font-weight: 500; }
em { font-style: normal; color: var(--accent); }
.container { width: min(1280px, calc(100% - 112px)); margin-inline: auto; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.dot { display: inline-block; width: 5px; height: 5px; border-radius: 50%; background: currentColor; flex: none; }
.skip { position: fixed; top: -100px; left: 20px; z-index: 20; padding: 14px; background: var(--bg); color: var(--ink); }
.skip:focus { top: 12px; }
.header { position: absolute; inset: 26px 0 auto; z-index: 5; padding-inline: 20px; color: #f2fffd; }
.nav { width: fit-content; max-width: 100%; margin-inline: auto; display: flex; align-items: center; gap: 40px; padding: 8px 9px 8px 18px; border: 1px solid #d6ffff47; border-radius: 40px; background: #033b4abd; backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); box-shadow: 0 5px 30px #002f4020; }
.brand { display: inline-flex; align-items: center; gap: 8px; font-size: 17px; letter-spacing: -.5px; font-weight: 550; white-space: nowrap; }
.brand svg { width: 28px; height: 28px; }
.nav-links { display: flex; gap: 27px; font-size: 13px; }
.nav-links a { padding-block: 8px; }
.nav-links a:hover { text-decoration: underline; text-underline-offset: 5px; }
.nav-open { display: inline-flex; gap: 17px; align-items: center; min-height: 40px; padding: 9px 16px; border-radius: 25px; font-size: 13px; white-space: nowrap; background: #ebfffa; color: #064b59; }
.nav-open:hover { background: #b4ffed; }
.button { min-height: 54px; display: inline-flex; align-items: center; justify-content: center; gap: 44px; padding: 0 26px; border: 1px solid transparent; border-radius: 32px; background: #eafffa; color: #064b59; font-size: 15px; font-weight: 550; transition: background .2s, box-shadow .2s; }
.button svg, .text-link svg { width: 17px; height: 17px; }
.button:hover { background: #b4ffed; box-shadow: 0 0 30px #b4ffed30; }
.hero { height: 100svh; min-height: 760px; max-height: 1200px; display: flex; align-items: end; position: relative; overflow: hidden; isolation: isolate; background: #064b60; color: #f1fffd; }
.world, .hero-shade { position: absolute; inset: 0; z-index: -1; pointer-events: none; }
.world { overflow: hidden; }
.scene-scroll, .scene-depth, .galaxy-scroll, .galaxy-depth { position: absolute; inset: 0; }
.scene-image, .grass-breath { position: absolute; inset: -28px; width: calc(100% + 56px); height: calc(100% + 56px); object-fit: cover; object-position: 52% 47%; }
.scene-image { max-width: none; }
.galaxy-orbit { width: min(86vw, 1320px); aspect-ratio: 1; position: absolute; left: 50%; top: 22%; transform: translate(-50%, -50%) rotate(-13deg) rotateX(64deg); }
.galaxy-spin { display: block; width: 100%; height: 100%; opacity: .9; }
.grass-depth { position: absolute; inset: 0; mask-image: linear-gradient(transparent 67%, #000 84%); -webkit-mask-image: linear-gradient(transparent 67%, #000 84%); }
.grass-breath { background: url('/home-assets/aqua-meadow.webp') 52% 47% / cover no-repeat; transform-origin: 50% 100%; }
.fireflies { position: absolute; inset: 0; }
.fireflies i { position: absolute; left: var(--x); top: var(--y); width: 3px; height: 3px; border-radius: 50%; background: #e9ffff; box-shadow: 0 0 9px 2px #c2fff891; opacity: .35; }
.fireflies i:nth-child(3n) { width: 2px; height: 2px; }
.pointer-light { position: absolute; width: 260px; height: 260px; left: 0; top: 0; margin: -130px; border-radius: 50%; background: radial-gradient(circle, #bdfff720 0, #bdfff709 36%, transparent 68%); opacity: 0; }
.ripple-pool { position: absolute; inset: 0; }
.ripple-pool i { position: absolute; top: 0; left: 0; width: 96px; height: 96px; margin: -48px; border: 1px solid #edfffbc9; border-radius: 50%; box-shadow: 0 0 15px #c9fffb35, inset 0 0 15px #c9fffb22; opacity: 0; }
.hero-shade { background: linear-gradient(180deg, #02364410 0%, transparent 45%, #003b4610 56%, #002d3ac4 88%, #002d3ade 100%); }
.hero-content { position: relative; padding-bottom: 23px; }
.hero-main { display: flex; align-items: end; justify-content: space-between; gap: 30px; padding-bottom: 33px; }
.hero-copy { position: relative; isolation: isolate; }
/* A feathered local scrim protects white type from individual bright flowers,
   without darkening the cat, galaxy or the rest of the meadow. */
.hero-copy::before { content: ''; position: absolute; inset: -12px -20px -18px; z-index: -1; background: #003847a6; border-radius: 20%; filter: blur(28px); pointer-events: none; }
.hero h1 { font-size: clamp(90px, 11.2vw, 166px); font-weight: 450; letter-spacing: -.065em; line-height: 1.04; padding-right: .08em; }
.hero h1 > span { display: block; overflow: hidden; padding-bottom: .07em; margin-bottom: -.07em; }
.title-letter { display: inline-block; }
.hero-subtitle { font-size: 20px; color: #e0fff8; margin-top: 13px; letter-spacing: -.2px; }
.hero-cta { margin-bottom: 6px; min-width: 186px; }
.hero-foot { display: flex; justify-content: space-between; align-items: center; gap: 20px; border-top: 1px solid #c4f8ee47; padding-top: 20px; min-height: 61px; position: relative; }
.hero-caption, .interaction-hint { font: 10px/1.5 var(--mono); color: #e1fff8; letter-spacing: .7px; }
.hero-caption { display: flex; gap: 20px; }
.hero-caption > span + span::before { content: '/'; margin-right: 20px; }
.scene-controls { display: flex; align-items: center; gap: 18px; }
.motion-toggle { flex: none; width: 38px; height: 38px; padding: 0; display: inline-flex; align-items: center; justify-content: center; border: 1px solid #d6fff766; border-radius: 50%; background: #003b4999; color: #effffa; font: 13px var(--sans); }
.motion-toggle[hidden] { display: none; }
.motion-toggle:hover { background: #185b65; }
.motion-toggle:disabled { cursor: default; opacity: .8; }
.scroll-cue { display: flex; align-items: center; justify-content: center; position: absolute; left: 50%; top: 16px; transform: translateX(-50%); width: 44px; height: 44px; border: 1px solid #c4f8ee57; border-radius: 50%; font: 20px var(--sans); }
.scroll-cue:hover { background: #c4f8ee1a; }
.agent-strip { padding-block: 32px; border-bottom: 1px solid var(--line); background: #eafff9; }
.agent-list { display: flex; justify-content: center; flex-wrap: wrap; gap: 20px clamp(25px, 5vw, 80px); font-size: 16px; font-weight: 500; letter-spacing: -.3px; }
.section { padding-block: 100px; }
h2 { font-size: clamp(46px, 5.3vw, 74px); line-height: 1.12; letter-spacing: -.04em; }
.section-head { display: flex; align-items: center; justify-content: space-between; gap: 45px; }
.connection-art { display: flex; align-items: center; justify-content: center; flex: 1; max-width: 420px; min-height: 180px; background: radial-gradient(ellipse, #7de9db29 0, transparent 65%); }
.connection-art > span { display: grid; place-items: center; width: 62px; height: 62px; border: 1px solid #9ccfc9; border-radius: 50%; background: #f6fffd; flex: none; }
.connection-art > span > svg { width: 24px; height: 24px; }
.connection-art > .connection-neko { width: 98px; height: 98px; border-color: #64c7c2; box-shadow: 0 0 0 12px #e6faf4, 0 0 0 13px #b6e4da, 0 0 55px #5fe6d146; }
.connection-art > .connection-neko svg { width: 61px; height: 61px; }
.connection-art > i { width: 65px; height: 1px; background: linear-gradient(90deg, #c4e3dd, #4eb5b5); }
.feature-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 48px; margin-top: 65px; }
.feature-grid article { border-top: 1px solid var(--line); padding-top: 24px; }
.feature-number { font: 10px/1.5 var(--mono); letter-spacing: .6px; color: var(--muted); }
h3 { font-size: 28px; letter-spacing: -.6px; margin-block: 22px 8px; }
.feature-grid p { font-size: 15px; color: var(--body); }
.eyebrow { color: var(--muted); font: 10px/1.6 var(--mono); letter-spacing: 1px; margin-bottom: 25px; }
.install-wrap { padding-block: 90px; background: #e0f8f3; background-image: radial-gradient(ellipse at 5% 100%, #b4ffedb0, transparent 55%); }
.install-wrap > .container { display: grid; grid-template-columns: .9fr 1.1fr; align-items: center; gap: 90px; }
.install-wrap h2 { font-size: clamp(60px, 6vw, 86px); }
.install-intro { max-width: 270px; color: var(--body); margin-block: 24px; font-size: 16px; }
.text-link { display: inline-flex; align-items: center; gap: 30px; font-size: 14px; border-bottom: 1px solid #70b0aa; padding-bottom: 7px; }
.install-panel { background: #f7fffc; border: 1px solid #c1e4db; border-radius: 18px; box-shadow: 0 20px 65px #065d5920; min-width: 0; }
.terminal-bar { padding: 17px 22px; border-bottom: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between; font: 10px/1.5 var(--mono); letter-spacing: .4px; color: var(--muted); }
.terminal-bar > span:first-child { display: flex; align-items: center; gap: 9px; }
.os-tabs { display: flex; gap: 6px; padding: 20px 22px 0; }
.os-tabs button { background: transparent; color: var(--muted); border: 1px solid transparent; border-radius: 25px; padding: 10px 17px; font-size: 13px; }
.os-tabs button[aria-selected="true"] { background: #064b59; color: #effffa; }
.os-tabs button:hover { border-color: #75b1ac; }
.install-content { padding: 25px 22px 23px; }
.step-label { font: 10px/1.6 var(--mono); letter-spacing: .3px; color: var(--muted); }
.command-box { background: #083e4b; border-radius: 10px; margin-top: 13px; padding: 18px; }
.command-box > code { display: block; color: #bdffec; font: 12px/1.9 var(--mono); overflow-wrap: anywhere; }
.command-box > code::before { content: '$ '; color: #b2d5d3; }
.command-bottom { display: flex; align-items: center; justify-content: space-between; gap: 15px; margin-top: 19px; }
.command-bottom > span { color: #c4e2dc; font: 10px/1.5 var(--mono); }
.copy { padding: 9px 13px; background: #c4ffed; border: 0; border-radius: 20px; color: #064b59; font: 11px var(--mono); flex: none; }
.copy:hover { background: #fff; }
.step-two { border-top: 1px solid var(--line); margin-top: 23px; padding-top: 21px; }
.step-two > p:last-child { margin-top: 10px; color: var(--body); font-size: 13px; line-height: 1.8; }
.step-two code { font: 11px var(--mono); color: var(--ink); }
.install-link, .download-row a { text-decoration: underline; text-underline-offset: 4px; }
.download-row { display: flex; justify-content: space-between; align-items: center; gap: 14px; margin-top: 23px; color: var(--body); font-size: 12px; }
.download-row > span { font: 10px var(--mono); text-align: right; }
.faq { display: grid; grid-template-columns: 1fr 1.2fr; gap: 100px; }
.faq h2 { font-size: 58px; }
details { border-top: 1px solid var(--line); }
details:last-child { border-bottom: 1px solid var(--line); }
summary { list-style: none; display: flex; gap: 22px; justify-content: space-between; align-items: center; padding: 23px 0; font-size: 18px; cursor: pointer; }
summary::-webkit-details-marker { display: none; }
summary::after { content: '+'; color: var(--accent); font-size: 23px; font-weight: 400; flex: none; }
details[open] summary::after { content: '−'; }
details > p { padding: 0 25px 23px 0; color: var(--body); font-size: 14px; line-height: 1.8; }
.closing { position: relative; overflow: hidden; isolation: isolate; background: #075365; color: #edfffc; padding-block: 90px; }
.closing > .container { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 35px; }
.closing h2 { font-size: clamp(70px, 7.5vw, 108px); letter-spacing: -.05em; }
.closing-orbit { position: absolute; width: 750px; height: 750px; border: 1px solid #b8fff041; border-radius: 50%; right: -150px; top: -180px; transform: rotate(-30deg) scaleY(.53); box-shadow: 0 0 0 42px #b8fff007, 0 0 0 43px #b8fff01c, 0 0 0 130px #b8fff005, 0 0 0 131px #b8fff016; background: radial-gradient(circle at 45% 50%, #82fff41d, transparent 60%); z-index: -1; }
.footer { display: flex; align-items: center; justify-content: space-between; gap: 25px; padding-block: 28px; color: var(--muted); font-size: 12px; }
.footer-brand { display: inline-flex; align-items: center; gap: 8px; font-size: 16px; font-weight: 550; color: var(--ink); }
.footer-brand svg { width: 28px; height: 28px; }
.footer-links { display: flex; gap: 27px; }
.footer-links a:hover { text-decoration: underline; text-underline-offset: 4px; }
.toast { position: fixed; z-index: 20; left: 50%; bottom: 24px; transform: translate(-50%, 15px); max-width: calc(100vw - 32px); width: max-content; padding: 15px 20px; background: #064b59; color: #f2fffa; box-shadow: 0 8px 30px #064b5933; border-radius: 14px; font-size: 14px; opacity: 0; visibility: hidden; transition: opacity .2s, transform .2s; }
.toast.visible { opacity: 1; visibility: visible; transform: translate(-50%, 0); }
@media (min-width: 901px) and (hover: hover) and (pointer: fine) {
  html:not([data-motion-off]) .scene-depth, html:not([data-motion-off]) .galaxy-depth, html:not([data-motion-off]) .grass-depth { will-change: transform; }
}
@media (max-width: 1000px) {
  .container { width: calc(100% - 72px); }
  .hero h1 { font-size: 108px; }
  .hero-subtitle { font-size: 18px; }
  .interaction-hint { display: none; }
  .galaxy-orbit { width: 1050px; }
  .connection-art { max-width: 330px; }
  .connection-art > i { width: 42px; }
  .connection-art > span { width: 48px; height: 48px; }
  .connection-art > .connection-neko { width: 80px; height: 80px; }
  .feature-grid { gap: 28px; }
  h3 { font-size: 25px; }
  .feature-grid p { font-size: 14px; }
  .install-wrap > .container { gap: 40px; grid-template-columns: .8fr 1.2fr; }
  .install-wrap h2 { font-size: 62px; }
  .faq { gap: 60px; }
}
@media (max-width: 650px) {
  .container { width: calc(100% - 40px); }
  .header { inset: 19px 0 auto; padding-inline: 16px; }
  .nav { padding: 7px 8px 7px 13px; gap: 22px; }
  .nav-links { display: none; }
  .brand { font-size: 16px; gap: 6px; }
  .brand svg { width: 26px; height: 26px; }
  .nav-open { font-size: 12px; padding: 9px 13px; gap: 11px; }
  .hero { min-height: 740px; max-height: 1000px; }
  .galaxy-orbit { width: 800px; top: 22%; }
  .scene-image, .grass-breath { object-position: 52% 48%; background-position: 52% 48%; }
  .hero-shade { background: linear-gradient(180deg, #02364410, transparent 44%, #003b4600 51%, #002d3ad1 85%, #002d3ae0); }
  .hero-content { padding-bottom: max(18px, env(safe-area-inset-bottom)); }
  .hero-main { align-items: start; flex-direction: column; gap: 23px; padding-bottom: 24px; }
  .hero h1 { font-size: clamp(72px, 21.4vw, 126px); letter-spacing: -.06em; }
  .hero-subtitle { font-size: 17px; margin-top: 9px; }
  .hero-cta { min-height: 47px; min-width: 153px; font-size: 14px; padding-inline: 22px; gap: 35px; margin-bottom: 0; }
  .hero-foot { padding-top: 15px; min-height: 55px; }
  .hero-caption { flex-direction: column; gap: 3px; font-size: 9px; letter-spacing: .3px; max-width: 115px; }
  .hero-caption > span + span::before { display: none; }
  .scroll-cue { width: 36px; height: 36px; top: 15px; font-size: 18px; }
  .motion-toggle { width: 36px; height: 36px; }
  .agent-strip { padding-block: 24px; }
  .agent-list { gap: 14px 24px; font-size: 13px; }
  .section { padding-block: 65px; }
  h2 { font-size: 46px; }
  .section-head { flex-direction: column; align-items: start; gap: 20px; }
  .connection-art { width: 100%; max-width: none; min-height: 150px; }
  .connection-art > i { width: 52px; }
  .feature-grid { grid-template-columns: 1fr; gap: 25px; margin-top: 28px; }
  .feature-grid article { padding-top: 20px; }
  .feature-number { font-size: 9px; }
  h3 { font-size: 29px; margin-block: 15px 6px; }
  .feature-grid p { font-size: 15px; }
  .install-wrap { padding-block: 62px; }
  .install-wrap > .container { grid-template-columns: 1fr; gap: 35px; }
  .install-wrap h2 { font-size: 66px; }
  .eyebrow { margin-bottom: 20px; }
  .install-intro { margin-block: 18px; max-width: none; font-size: 15px; }
  .install-panel { border-radius: 14px; }
  .terminal-bar { padding: 16px; font-size: 9px; }
  .os-tabs { padding: 19px 15px 0; gap: 3px; }
  .os-tabs button { padding: 9px 14px; font-size: 12px; }
  .install-content { padding: 22px 15px 20px; }
  .command-box { padding: 15px; }
  .command-box > code { font-size: 11px; }
  .command-bottom { gap: 9px; }
  .command-bottom > span { font-size: 9px; }
  .step-label { font-size: 9px; }
  .download-row { gap: 9px; font-size: 11px; }
  .download-row > span { font-size: 9px; }
  .faq { grid-template-columns: 1fr; gap: 33px; }
  .faq h2 { font-size: 48px; }
  summary { font-size: 17px; padding-block: 22px; }
  details > p { padding-right: 8px; }
  .closing { padding-block: 62px; }
  .closing > .container { align-items: start; flex-direction: column; gap: 32px; }
  .closing h2 { font-size: clamp(54px, 15.4vw, 90px); letter-spacing: -.05em; white-space: nowrap; }
  .closing .button { min-height: 50px; font-size: 14px; }
  .footer { align-items: start; flex-direction: column; gap: 22px; padding-block: 26px; }
  .footer-links { gap: 25px; font-size: 11px; }
}
@media (max-width: 370px) {
  .hero h1 { font-size: 70px; }
  .hero-subtitle { font-size: 15px; }
  .nav { gap: 12px; }
  .brand { font-size: 15px; }
  .nav-open { font-size: 11px; gap: 9px; padding-inline: 11px; }
  .scene-image, .grass-breath { object-position: 52% 45%; background-position: 52% 45%; }
  .copy { padding-inline: 10px; font-size: 10px; }
  .command-bottom > span { max-width: 100px; }
  .download-row { font-size: 10px; }
  .download-row > span { font-size: 8px; }
  .closing h2 { font-size: 51px; }
}
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto !important; }
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`;
