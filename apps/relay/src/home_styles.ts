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
html { scroll-behavior: smooth; scroll-padding-top: 110px; }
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
.header { position: fixed; inset: 26px 0 auto; z-index: 10; padding-inline: 20px; color: #f2fffd; pointer-events: none; transition: transform .24s ease, opacity .2s ease; }
.header[data-nav-hidden] { transform: translateY(calc(-100% - 40px)); opacity: 0; }
html[data-motion-off] .header { transition: none; }
.nav { position: relative; width: fit-content; max-width: 100%; margin-inline: auto; display: flex; align-items: center; gap: 24px; padding: 8px 9px 8px 18px; border: 1px solid #d6ffff47; border-radius: 40px; background: #033b4abd; backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); box-shadow: 0 5px 30px #002f4020; pointer-events: auto; transition: background .25s, color .25s, box-shadow .25s; }
.nav::after { content: ''; position: absolute; bottom: 3px; left: 25px; right: 25px; height: 2px; border-radius: 1px; background: #258b76; opacity: 0; transform: scaleX(var(--read-progress, 0)); transform-origin: left; pointer-events: none; }
.brand { display: inline-flex; align-items: center; gap: 8px; font-size: 17px; letter-spacing: -.5px; font-weight: 550; white-space: nowrap; }
.brand svg { width: 28px; height: 28px; }
.nav-links { display: flex; gap: 3px; font-size: 13px; }
.nav-links a { padding: 10px 12px; border-radius: 24px; }
.nav-links a:hover, .nav-links a[aria-current] { background: #c4ffed1c; }
.nav-links a[aria-current] { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 5px; }
.nav-open { display: inline-flex; gap: 17px; align-items: center; min-height: 40px; padding: 9px 16px; border-radius: 25px; font-size: 13px; white-space: nowrap; background: #ebfffa; color: #064b59; }
.nav-open:hover { background: #b4ffed; }
.open-short, .nav-menu { display: none; }
.header[data-scrolled] .nav { background: #f6fffaed; border-color: #b8dcd3; color: var(--ink); box-shadow: 0 8px 35px #03493d16; }
.header[data-scrolled] .nav::after { opacity: 1; }
.header[data-scrolled] .nav-links a:hover, .header[data-scrolled] .nav-links a[aria-current] { background: #dbf4eb; }
.header[data-scrolled] .nav-open { background: #064b59; color: #f2fffd; }
.header[data-scrolled] .nav-open:hover { background: #087e86; }
.menu-toggle { list-style: none; width: 44px; min-height: 44px; padding: 0; display: flex; align-items: center; flex-direction: column; justify-content: center; gap: 5px; border: 1px solid #d6ffff47; border-radius: 50%; cursor: pointer; }
.menu-toggle::-webkit-details-marker { display: none; }
.menu-toggle::after { content: none; }
.menu-toggle span { width: 16px; height: 1px; background: currentColor; transition: transform .2s; }
.nav-menu[open] .menu-toggle span:first-child { transform: translateY(3px) rotate(45deg); }
.nav-menu[open] .menu-toggle span:last-child { transform: translateY(-3px) rotate(-45deg); }
.header[data-scrolled] .menu-toggle { border-color: #b8dcd3; }
.menu-panel { position: absolute; top: calc(100% + 10px); left: 0; right: 0; max-height: calc(100vh - 112px); max-height: calc(100dvh - 112px - env(safe-area-inset-bottom)); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; padding: 25px; background: #f6fffa; color: var(--ink); border: 1px solid #baded4; border-radius: 24px; box-shadow: 0 22px 50px #003f4033; }
.menu-label { font: 10px/1.6 var(--mono); color: var(--muted); letter-spacing: 1px; margin-bottom: 14px; }
.menu-panel > a { display: flex; gap: 16px; align-items: center; padding: 16px 0; font-size: 22px; letter-spacing: -.5px; border-bottom: 1px solid var(--line); }
.menu-panel > a > span:first-child { font: 10px var(--mono); color: var(--muted); }
.menu-panel > a > span:last-child { margin-left: auto; font-size: 19px; }
.menu-panel > a[aria-current] { color: #087e86; text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 5px; }
.menu-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 22px; }
.menu-foot > span { font: 10px var(--mono); letter-spacing: .6px; color: var(--muted); }
.menu-foot > a { font-size: 12px; padding: 5px 0; }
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
.agent-strip { padding-block: 34px; border-bottom: 1px solid var(--line); background: #effcf5; }
.agent-strip > .container { display: flex; align-items: center; gap: 55px; }
.agent-label { display: flex; align-items: center; gap: 9px; color: var(--muted); font: 9px/1.7 var(--mono); letter-spacing: 1px; white-space: nowrap; }
.agent-list { flex: 1; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 16px 25px; font-size: 18px; font-weight: 500; letter-spacing: -.4px; }
.section { padding-block: 108px; }
h2 { font-size: clamp(46px, 5.3vw, 74px); line-height: 1.12; letter-spacing: -.04em; }
.section-head { display: flex; align-items: end; justify-content: space-between; gap: 45px; }
.section-aside { font-size: 16px; color: var(--body); padding-bottom: 8px; }
.eyebrow { display: flex; align-items: center; gap: 10px; color: var(--muted); font: 10px/1.6 var(--mono); letter-spacing: 1px; margin-bottom: 26px; }
.chapter-number { display: inline-grid; place-items: center; width: 25px; height: 25px; border: 1px solid #b6d7c9; border-radius: 50%; font-size: 9px; letter-spacing: 0; }
.feature-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 22px; margin-top: 55px; }
.feature-grid article { min-width: 0; overflow: hidden; background: #e8f6ed; border: 1px solid #c7dfd1; border-radius: 24px; }
.feature-grid .feature-local { grid-column: 1 / -1; display: grid; grid-template-columns: .85fr 1.15fr; align-items: center; background: #e1f3e6; }
.feature-grid .feature-devices { background: #e9f5f2; border-color: #c5ded8; }
.feature-copy { padding: 12px 36px 34px; }
.feature-local .feature-copy { padding: 42px; }
.feature-number { font: 10px/1.6 var(--mono); letter-spacing: .7px; color: var(--muted); }
.feature-grid h3 { font-size: clamp(26px, 2.7vw, 38px); line-height: 1.17; letter-spacing: -.035em; margin-block: 17px 12px; }
.feature-local h3 { font-size: clamp(30px, 3.3vw, 47px); }
.feature-grid p { font-size: 15px; color: var(--body); }
.feature-art { position: relative; isolation: isolate; overflow: hidden; padding: 18px 28px 0; }
.art-depth { position: relative; }
.art-depth > svg { display: block; width: 100%; height: auto; }
.art-halo { position: absolute; inset: 0 auto auto 0; width: 260px; height: 260px; border-radius: 50%; background: radial-gradient(circle, #fffef4 0, #c2fff04d 45%, transparent 70%); opacity: 0; pointer-events: none; }
.local-art { padding: 18px 12px 28px 0; }
.art-caption { position: absolute; bottom: 13px; right: 28px; font: 10px/1.5 var(--mono); letter-spacing: .8px; color: #437367; }
.art-piece { transition: transform .5s cubic-bezier(.2,.6,.3,1); }
.install-wrap { padding-block: 98px; border-block: 1px solid #c7dfd2; background: #e0f1e7; }
.install-wrap > .container { display: grid; grid-template-columns: .9fr 1.1fr; align-items: center; gap: 90px; }
.install-wrap h2 { font-size: clamp(60px, 6vw, 86px); }
.install-intro { max-width: 270px; color: var(--body); margin-block: 24px; font-size: 16px; }
.text-link { display: inline-flex; align-items: center; gap: 30px; font-size: 14px; border-bottom: 1px solid #70b0aa; padding-block: 7px; }
.text-link:hover svg { transform: translate(2px, -2px); }
.text-link svg { transition: transform .2s; }
.install-trail { width: 100%; max-width: 350px; margin-top: 36px; color: #3d6e60; font: 9px/1.5 var(--mono); letter-spacing: .5px; }
.journey-art { display: block; width: 100%; height: auto; overflow: visible; }
.trail-labels { display: flex; justify-content: space-between; padding-inline: 4% 9%; gap: 12px; }
.install-panel { overflow: hidden; background: #083e4b; color: #edfff7; border: 1px solid #396d72; border-radius: 24px; box-shadow: 0 28px 65px #065d5924; min-width: 0; }
.install-panel :is(button, a, [tabindex]):focus-visible { outline-color: #c4ffed; }
.terminal-bar { padding: 19px 25px; border-bottom: 1px solid #4e83874d; display: flex; align-items: center; justify-content: space-between; font: 10px/1.5 var(--mono); letter-spacing: .4px; color: #bdded5; }
.terminal-bar > span:first-child { display: flex; align-items: center; gap: 9px; }
.terminal-lights { display: flex; gap: 5px; }
.terminal-lights i { width: 5px; height: 5px; border: 1px solid #8cbfb1; border-radius: 50%; }
.terminal-lights i:first-child { background: #a1dfc8; }
.os-tabs { display: flex; gap: 4px; margin: 22px 25px 0; padding: 4px; border: 1px solid #5c92914d; border-radius: 30px; background: #033441; }
.os-tabs button { display: inline-flex; flex: 1; align-items: center; justify-content: center; gap: 8px; min-width: 0; min-height: 44px; background: transparent; color: #bdded5; border: 1px solid transparent; border-radius: 25px; padding: 10px 12px; font-size: 13px; }
.os-tabs button > svg { width: 16px; height: 16px; flex: none; }
.os-tabs button[aria-selected="true"] { background: #c4ffed; color: #064b59; box-shadow: 0 2px 9px #001f2933; }
.os-tabs button:hover { border-color: #87b6aa; }
.install-content { padding: 25px; }
.step-label { font: 10px/1.6 var(--mono); letter-spacing: .3px; color: #bdded5; }
.command-box { background: #0d4b57; border: 1px solid #598b8c80; border-radius: 13px; margin-top: 13px; padding: 21px; }
.command-line { display: flex; align-items: baseline; gap: 10px; }
.command-line > code { min-width: 0; color: #d0ffee; font: 12px/1.9 var(--mono); overflow-wrap: anywhere; }
.command-prompt { flex: none; color: #a5d5cd; font: 11px/1.9 var(--mono); user-select: none; }
.command-bottom { display: flex; align-items: center; justify-content: space-between; gap: 15px; margin-top: 19px; }
.command-bottom > span { color: #c4e2dc; font: 10px/1.5 var(--mono); }
.copy { min-height: 44px; padding: 10px 15px; background: #c4ffed; border: 0; border-radius: 24px; color: #064b59; font: 11px var(--mono); flex: none; }
.copy:hover { background: #fff; }
.step-two { border-top: 1px solid #4e838766; margin-top: 25px; padding-top: 23px; }
.step-two > p:last-child { margin-top: 10px; color: #c3dfd7; font-size: 13px; line-height: 1.8; }
.step-two code { font: 11px var(--mono); color: #edfff7; }
.install-link, .download-row a { text-decoration: underline; text-underline-offset: 4px; }
.download-row { display: flex; justify-content: space-between; align-items: center; gap: 14px; margin-top: 22px; color: #bdded5; font-size: 12px; }
.download-row a { padding-block: 7px; }
.download-row > span { font: 10px var(--mono); text-align: right; }
.faq { display: grid; grid-template-columns: 1fr 1.2fr; gap: 100px; }
.faq h2 { font-size: clamp(48px, 4.8vw, 68px); }
.faq-doodle { position: relative; display: grid; place-items: center; width: 105px; height: 105px; margin: 42px 0 0 12px; border: 1px solid #a7ccba; border-radius: 50%; background: #eaf7ef; transform: rotate(-14deg); }
.faq-doodle > span { font-size: 68px; font-weight: 300; line-height: 1; }
.faq-doodle > i { position: absolute; inset: 26px -18px; border: 1px solid #7eaf9b; border-radius: 50%; transform: rotate(-20deg); }
.faq details { border-top: 1px solid var(--line); padding-inline: 18px; border-radius: 0; transition: background .2s, box-shadow .2s; }
.faq details[open] { background: #e4f5eb; box-shadow: inset 3px 0 #278b77; border-radius: 0 0 14px 14px; }
.faq details:last-child { border-bottom: 1px solid var(--line); }
.faq summary { list-style: none; display: flex; gap: 20px; align-items: center; padding: 27px 12px; font-size: 18px; cursor: pointer; }
.faq summary::-webkit-details-marker { display: none; }
.question-number { color: var(--muted); font: 10px var(--mono); }
.faq summary > span:nth-child(2) { flex: 1; }
.faq summary::after { content: '+'; color: var(--accent); font-size: 24px; font-weight: 400; flex: none; }
.faq summary:hover { color: var(--accent); }
.faq summary:focus-visible { outline-color: var(--accent); outline-offset: -4px; border-radius: 8px; }
.faq details:not([open]):hover { background: #edf9f2; }
.faq details[open] summary::after { content: '−'; }
.faq details > p { padding: 0 25px 26px 47px; color: var(--body); font-size: 14px; line-height: 1.8; }
.closing { position: relative; overflow: hidden; isolation: isolate; min-height: 440px; background: #064955; color: #edfffc; padding-block: 82px; }
.closing > .container { position: relative; }
.closing .eyebrow { color: #c0e6da; margin-bottom: 23px; }
.closing h2 { font-size: clamp(70px, 8.3vw, 120px); line-height: 1.1; letter-spacing: -.05em; }
.closing .button { margin-top: 30px; }
.closing-horizon { position: absolute; inset: 0; z-index: -1; pointer-events: none; }
.closing-horizon > svg { display: block; width: 100%; height: 100%; }
.footer { overflow: hidden; background: radial-gradient(ellipse at 88% 75%, #cfefdc88, transparent 38%), #e8f6ed; color: var(--ink); }
.footer-top { display: grid; grid-template-columns: 1.6fr 1fr 1fr; gap: 50px; padding-block: 64px 44px; }
.footer-brand { display: inline-flex; align-items: center; gap: 8px; font-size: 18px; font-weight: 550; letter-spacing: -.5px; }
.footer-brand svg { width: 32px; height: 32px; }
.footer-intro > p { margin-top: 15px; font-size: 14px; color: var(--body); }
.footer-links { display: flex; flex-direction: column; align-items: start; gap: 2px; }
.footer-label { font: 11px/1.7 var(--mono); letter-spacing: 1px; color: var(--muted); margin-bottom: 15px; }
.footer-links > a { display: inline-flex; align-items: center; min-width: 44px; min-height: 44px; font-size: 14px; padding-block: 7px; }
.footer-links > a:hover { text-decoration: underline; text-underline-offset: 4px; }
.footer-wordmark { display: flex; align-items: center; justify-content: space-between; gap: 20px; font-size: clamp(64px, 20vw, 300px); line-height: 1.1; font-weight: 450; letter-spacing: -.075em; white-space: nowrap; padding-block: 10px 25px; }
.footer-star { position: relative; width: clamp(24px, 6.2vw, 90px); flex: none; color: #258b76; }
.footer-star::before, .footer-star::after { content: ''; position: absolute; border: 1px solid #9dccb777; border-radius: 50%; pointer-events: none; }
.footer-star::before { inset: -30% 0; transform: rotate(-28deg); }
.footer-star::after { inset: 0 -30%; transform: rotate(-28deg); }
.footer-star > svg { width: 100%; height: auto; stroke-width: 1; transition: transform .65s cubic-bezier(.2,.6,.3,1); }
.footer-bottom { display: flex; align-items: center; justify-content: space-between; gap: 20px; border-top: 1px solid #bcd9c8; padding-block: 18px; font: 11px/1.6 var(--mono); letter-spacing: .3px; color: #3f6d5e; }
.back-top { display: inline-flex; align-items: center; gap: 16px; font: 12px var(--sans); letter-spacing: 0; scroll-margin-block: 12px; }
.back-top > span { display: grid; place-items: center; flex: none; width: 44px; height: 44px; border: 1px solid #a3c9b4; border-radius: 50%; font-size: 20px; transition: background .2s, color .2s, border-color .2s, transform .2s; }
.back-top:hover > span, .back-top:focus-visible > span { background: #064b59; border-color: #064b59; color: #f2fffa; }
.toast { position: fixed; z-index: 20; left: 50%; bottom: 24px; transform: translate(-50%, 15px); max-width: calc(100vw - 32px); width: max-content; padding: 15px 20px; background: #064b59; color: #f2fffa; box-shadow: 0 8px 30px #064b5933; border-radius: 14px; font-size: 14px; opacity: 0; visibility: hidden; transition: opacity .2s, transform .2s; }
.toast.visible { opacity: 1; visibility: visible; transform: translate(-50%, 0); }
@media (forced-colors: active) {
  .os-tabs button[aria-selected="true"] { border-color: Highlight; text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 4px; }
  .menu-toggle span { background: none; border-top: 1px solid currentColor; }
}
@media (min-width: 901px) and (hover: hover) and (pointer: fine) {
  html:not([data-motion-off]) .scene-depth, html:not([data-motion-off]) .galaxy-depth, html:not([data-motion-off]) .grass-depth { will-change: transform; }
}
@media (min-width: 901px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
  html:not([data-motion-off]) .feature-grid article:hover .art-piece { transform: translateY(-4px); }
  html:not([data-motion-off]) .footer-star:hover > svg { transform: rotate(45deg); }
  html:not([data-motion-off]) .back-top:hover > span { transform: translateY(-2px); }
}
@media (min-width: 651px) and (max-width: 1100px) {
  .closing-horizon { inset: auto -55px 0 auto; width: 1100px; height: 352px; }
}
@media (max-width: 1000px) {
  .container { width: calc(100% - 72px); }
  .hero h1 { font-size: 108px; }
  .hero-subtitle { font-size: 18px; }
  .interaction-hint { display: none; }
  .galaxy-orbit { width: 1050px; }
  .agent-strip > .container { align-items: start; flex-direction: column; gap: 17px; }
  .agent-list { width: 100%; justify-content: space-between; font-size: 16px; }
  .feature-grid { gap: 18px; }
  .feature-copy { padding: 10px 26px 28px; }
  .feature-local .feature-copy { padding: 30px; }
  .feature-art { padding-inline: 16px; }
  .local-art { padding-left: 0; }
  .feature-grid p { font-size: 14px; }
  .install-wrap > .container { gap: 40px; grid-template-columns: .8fr 1.2fr; }
  .install-wrap h2 { font-size: 62px; }
  .faq { gap: 60px; }
}
@media (max-width: 650px) {
  .container { width: calc(100% - 40px); }
  .header { inset: 19px 0 auto; padding-inline: 16px; }
  .nav { padding: 7px; padding-left: 13px; gap: 8px; }
  .nav-links { display: none; }
  .nav-menu { display: block; }
  .open-full { display: none; }
  .open-short { display: inline; }
  .brand { font-size: 16px; gap: 6px; }
  .brand svg { width: 26px; height: 26px; }
  .nav-open { min-height: 44px; font-size: 12px; padding: 9px 14px; gap: 10px; }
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
  .agent-strip > .container { align-items: center; gap: 18px; }
  .agent-list { justify-content: center; gap: 14px 24px; font-size: 14px; }
  .section { padding-block: 68px; }
  h2 { font-size: 46px; }
  .section-head { flex-direction: column; align-items: start; gap: 20px; }
  .section-aside { font-size: 14px; padding: 0; }
  .feature-grid { grid-template-columns: 1fr; gap: 16px; margin-top: 30px; }
  .feature-grid article { border-radius: 20px; }
  .feature-grid .feature-local { grid-template-columns: 1fr; }
  .feature-local .feature-copy { padding: 28px 25px 14px; }
  .feature-local h3 { font-size: 34px; }
  .feature-copy { padding: 8px 25px 28px; }
  .feature-art { padding: 14px 13px 0; }
  .local-art { padding: 0 3px 26px; }
  .local-art .art-detail { display: none; }
  .art-caption { right: 20px; bottom: 12px; font-size: 9px; }
  .feature-number { font-size: 9px; }
  .feature-grid h3 { font-size: 29px; margin-block: 15px 10px; }
  .feature-grid .feature-local h3 { font-size: 34px; }
  .feature-grid p { font-size: 14px; }
  .install-wrap { padding-block: 62px; }
  .install-wrap > .container { grid-template-columns: 1fr; gap: 35px; }
  .install-wrap h2 { font-size: 66px; }
  .eyebrow { margin-bottom: 20px; }
  .install-intro { margin-block: 18px; max-width: none; font-size: 15px; }
  .install-trail { margin-top: 28px; }
  .install-panel { border-radius: 20px; }
  .terminal-bar { padding: 16px; font-size: 9px; }
  .os-tabs { margin: 19px 15px 0; gap: 2px; }
  .os-tabs button { padding: 9px 8px; gap: 6px; font-size: 12px; }
  .os-tabs button > svg { width: 14px; height: 14px; }
  .install-content { padding: 22px 15px 20px; }
  .command-box { padding: 15px; }
  .command-line { gap: 8px; }
  .command-line > code { font-size: 11px; }
  .command-bottom { gap: 9px; }
  .command-bottom > span { font-size: 9px; }
  .step-label { font-size: 9px; }
  .download-row { gap: 9px; font-size: 11px; }
  .download-row > span { font-size: 9px; }
  .faq { grid-template-columns: 1fr; gap: 33px; }
  .faq h2 { font-size: 48px; }
  .faq-doodle { display: none; }
  .faq summary { font-size: 17px; padding-block: 24px; gap: 14px; }
  .faq details > p { padding-left: 38px; padding-right: 18px; }
  .closing { min-height: 420px; padding-block: 62px; }
  .closing-horizon { inset: auto -100px 0 auto; width: 850px; height: 272px; }
  .horizon-cat { transform: translateX(-55px); }
  .closing h2 { font-size: clamp(54px, 15.4vw, 90px); letter-spacing: -.05em; white-space: nowrap; }
  .closing .button { min-height: 50px; font-size: 14px; }
  .footer-top { grid-template-columns: 1fr 1fr; gap: 30px; padding-block: 42px 25px; }
  .footer-intro { grid-column: 1 / -1; }
  .footer-intro > p { margin-top: 12px; font-size: 13px; }
  .footer-label { margin-bottom: 9px; }
  .footer-links > a { font-size: 13px; }
  .footer-wordmark { gap: 12px; padding-block: 6px 20px; }
  .footer-bottom { gap: 10px; font-size: 10px; letter-spacing: .1px; padding-block: 15px; }
  .back-top { gap: 10px; font-size: 11px; }
}
@media (max-width: 370px) {
  .os-tabs button { padding-inline: 6px; gap: 5px; font-size: 11px; }
  .hero h1 { font-size: 70px; }
  .hero-subtitle { font-size: 15px; }
  .nav { gap: 7px; }
  .brand { font-size: 15px; }
  .nav-open { font-size: 12px; gap: 8px; padding-inline: 12px; }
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
