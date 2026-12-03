/** Homepage art direction: Obsidian workspace, soft sage, and warm Paper. */
export const homeStyles = `
:root {
  color-scheme: dark;
  --bg: #101211;
  --panel: #181c19;
  --line: #303730;
  --ink: #eeeee7;
  --body: #bec5bc;
  --muted: #9da69b;
  --accent: #c4e5ad;
  --paper: #e9e9de;
  --mono: ui-monospace, SFMono-Regular, Consolas, monospace;
  --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
* {
  box-sizing: border-box;
}
html {
  scroll-behavior: smooth;
  scroll-padding-top: 32px;
}
body {
  margin: 0;
  background: var(--bg);
  color: var(--ink);
  font-family: var(--sans);
  -webkit-font-smoothing: antialiased;
}
a {
  color: inherit;
  text-decoration: none;
}
button {
  font: inherit;
  cursor: pointer;
}
button,
a,
summary {
  -webkit-tap-highlight-color: transparent;
}
a:focus-visible,
button:focus-visible,
summary:focus-visible,
[tabindex]:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 5px;
}
::selection {
  background: var(--accent);
  color: var(--bg);
}
svg {
  display: block;
}
p {
  margin: 0;
  line-height: 1.75;
}
h1,
h2,
h3 {
  margin: 0;
  font-weight: 450;
}
figure {
  margin: 0;
}
.container {
  width: min(1240px, calc(100% - 112px));
  margin-inline: auto;
}
.mono {
  font: 11px/1.6 var(--mono);
  letter-spacing: 0.9px;
}
.muted {
  color: var(--muted);
}
.dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
  flex: none;
}
.skip {
  position: fixed;
  top: -100px;
  left: 20px;
  z-index: 20;
  padding: 14px;
  background: var(--paper);
  color: var(--bg);
}
.skip:focus {
  top: 12px;
}
.header {
  border-bottom: 1px solid var(--line);
}
.nav {
  height: 88px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 28px;
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 22px;
  letter-spacing: -0.8px;
  font-weight: 650;
}
.brand svg {
  width: 34px;
  height: 34px;
}
.brand sup {
  align-self: flex-start;
  font: 10px var(--mono);
  color: var(--muted);
  margin-top: 7px;
  margin-left: 2px;
}
.nav-links {
  display: flex;
  gap: 32px;
  font-size: 13px;
  color: var(--body);
}
.nav-links a:hover,
.text-link:hover,
.footer a:hover {
  color: var(--accent);
}
.nav-end {
  display: flex;
  align-items: center;
  gap: 24px;
  font-size: 13px;
}
.button {
  min-height: 50px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 30px;
  background: var(--accent);
  color: var(--bg);
  border: 1px solid var(--accent);
  border-radius: 4px;
  padding: 0 21px;
  font-size: 14px;
  font-weight: 600;
  transition:
    background 0.18s,
    transform 0.18s;
}
.button:hover {
  background: #dbf4c8;
  transform: translateY(-2px);
}
.button.small {
  min-height: 38px;
  padding: 0 15px;
  font-size: 12px;
  gap: 20px;
}
.button svg,
.text-link svg {
  width: 16px;
  height: 16px;
}
.text-link {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  font-size: 13px;
}
.arrow {
  font-size: 20px;
  font-weight: 400;
}
.hero {
  padding-top: 30px;
  position: relative;
}
.hero-index {
  display: flex;
  justify-content: space-between;
  gap: 20px;
  color: var(--muted);
}
.hero-index > span:first-child {
  display: flex;
  align-items: center;
  gap: 9px;
}
.hero-grid {
  display: grid;
  grid-template-columns: 0.91fr 1.2fr;
  align-items: center;
  gap: 44px;
  padding: 66px 0 84px;
}
.hero-copy {
  position: relative;
  z-index: 1;
}
.hero h1 {
  font-size: clamp(62px, 6.2vw, 88px);
  line-height: 1.06;
  letter-spacing: -4.6px;
}
.hero h1 em {
  font-family: Georgia, "Times New Roman", serif;
  font-weight: 400;
  color: var(--accent);
  letter-spacing: -4px;
}
.hero-intro {
  max-width: 365px;
  color: var(--body);
  font-size: 15px;
  margin: 26px 0 27px;
}
.hero-actions {
  display: flex;
  align-items: center;
  gap: 25px;
}
.hero-note {
  color: var(--muted);
  font-size: 11px;
  margin-top: 18px;
  display: flex;
  gap: 10px;
  align-items: center;
}
.hero-note span + span:before {
  content: "·";
  padding-right: 10px;
}
.hero-art {
  position: relative;
  padding: 36px 0 44px;
  min-width: 0;
}
.hero-art:before {
  content: "";
  position: absolute;
  inset: 0 -20px;
  background-image: radial-gradient(#555f4c 1px, transparent 1px);
  background-size: 18px 18px;
  opacity: 0.23;
  mask-image: linear-gradient(transparent, #000 12%, #000 80%, transparent);
}
.art-label {
  position: absolute;
  top: 0;
  left: 10px;
  display: flex;
  gap: 12px;
  align-items: center;
  color: var(--muted);
  font: 10px var(--mono);
  letter-spacing: 0.6px;
}
.art-label:before {
  content: "+";
  color: var(--accent);
  font-size: 18px;
}
.art-label:after {
  content: "";
  width: 70px;
  height: 1px;
  background: var(--line);
}
.workspace {
  position: relative;
  background: #0d0f0e;
  border: 1px solid #414a3e;
  border-radius: 9px;
  box-shadow: 0 25px 80px #0006;
  overflow: hidden;
}
.windowbar {
  display: flex;
  align-items: center;
  gap: 13px;
  padding: 12px 15px;
  border-bottom: 1px solid #2a2f29;
  background: #1b201b;
  color: #adb6a8;
  font: 10px var(--mono);
}
.traffic {
  display: flex;
  gap: 5px;
}
.traffic i {
  width: 6px;
  height: 6px;
  background: #555f50;
  border-radius: 50%;
}
.windowbar > span:last-child {
  margin-left: auto;
  font-size: 9px;
  color: #c6d1bf;
}
.workspace-body {
  display: grid;
  grid-template-columns: 155px minmax(0, 1fr);
  min-height: 342px;
}
.ws-sidebar {
  background: #151915;
  border-right: 1px solid #292e28;
  padding: 19px 12px;
  font-size: 10px;
}
.ws-brand {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  margin-bottom: 25px;
}
.ws-brand svg {
  width: 21px;
  height: 21px;
}
.ws-label {
  font: 8px var(--mono);
  letter-spacing: 1px;
  color: #a5afa0;
  margin: 18px 5px 9px;
}
.ws-host {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 8px 6px;
  color: #bcc5b7;
  border-radius: 4px;
}
.ws-host.active {
  background: #293126;
  color: #e2e9db;
}
.ws-host .dot {
  margin-left: auto;
  width: 4px;
  height: 4px;
}
.monitor {
  display: inline-block;
  width: 11px;
  height: 8px;
  border: 1px solid currentColor;
  border-radius: 1px;
  position: relative;
  flex: none;
}
.monitor:after {
  content: "";
  position: absolute;
  width: 5px;
  left: 2px;
  bottom: -3px;
  border-bottom: 1px solid currentColor;
}
.ws-project {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 8px 6px;
}
.project-icon {
  display: grid;
  place-items: center;
  width: 17px;
  height: 17px;
  border: 1px solid #3d4538;
  border-radius: 3px;
  font: 9px var(--mono);
}
.ws-session {
  padding: 7px 0 7px 31px;
  font-size: 9px;
  color: #acb5a6;
}
.ws-session.selected {
  color: var(--accent);
}
.ws-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.ws-top {
  padding: 13px 17px;
  border-bottom: 1px solid #252b24;
  font-size: 9px;
  color: #afb8a8;
  display: flex;
  justify-content: space-between;
  gap: 10px;
}
.ws-top b {
  font-weight: 400;
  color: #e4e9de;
}
.ws-conversation {
  padding: 22px 20px 12px;
  font-size: 11px;
  flex: 1;
}
.user-message {
  background: #242a22;
  border: 1px solid #333c2e;
  border-radius: 6px 6px 1px 6px;
  padding: 10px 13px;
  margin: 0 0 22px 25px;
  color: #e0e7d9;
  line-height: 1.6;
}
.agent-name {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 10px;
  font-weight: 600;
  margin-bottom: 11px;
}
.claude-mark {
  font-size: 20px;
  color: #dfb399;
  line-height: 1;
}
.ws-conversation p {
  font-size: 11px;
  color: #c3cdbb;
  line-height: 1.8;
}
.file-change {
  margin-top: 15px;
  padding: 9px 10px;
  border: 1px solid #35412e;
  border-radius: 4px;
  background: #171e14;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font: 9px var(--mono);
  color: #baccad;
  gap: 12px;
}
.file-change span:last-child {
  color: #bddca6;
}
.code-lines {
  font: 10px/1.8 var(--mono);
  margin-top: 7px;
  padding: 9px 10px;
  background: #10170e;
  color: #b1cb9d;
  border-radius: 3px;
  overflow: hidden;
  white-space: nowrap;
}
.code-lines span {
  color: #7f9270;
  display: inline-block;
  width: 18px;
}
.ws-composer {
  margin: 0 15px 14px;
  padding: 11px;
  border: 1px solid #3b4435;
  border-radius: 6px;
  background: #1c2219;
  color: #aab69f;
  font-size: 10px;
}
.composer-tools {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 14px;
  font-size: 8px;
}
.send {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  background: #d2e5c4;
  color: #10170c;
  border-radius: 3px;
  font-size: 14px;
}
.workspace-bottom {
  padding: 7px 13px;
  background: #20271c;
  border-top: 1px solid #343f2d;
  display: flex;
  justify-content: space-between;
  color: #bdcfb0;
  font: 8px var(--mono);
}
.phone {
  position: absolute;
  width: 158px;
  right: -25px;
  bottom: -10px;
  padding: 9px;
  background: #181d17;
  border: 2px solid #65745b;
  outline: 5px solid #10150e;
  border-radius: 24px;
  box-shadow: -15px 15px 35px #0008;
}
.phone-screen {
  background: #10150f;
  border-radius: 16px;
  padding: 8px 9px 12px;
  min-height: 240px;
}
.phone-time {
  display: flex;
  justify-content: space-between;
  font: 8px var(--mono);
  color: #e3ebdd;
  margin-bottom: 15px;
}
.phone-island {
  width: 37px;
  height: 9px;
  background: #000;
  border-radius: 8px;
  position: absolute;
  top: 17px;
  left: 58px;
}
.phone-title {
  font-size: 10px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.phone-host {
  font-size: 8px;
  color: #b4c1a9;
  margin: 10px 0 16px;
  display: flex;
  gap: 5px;
  align-items: center;
}
.phone-host .dot {
  width: 4px;
  height: 4px;
}
.phone-message {
  padding: 10px 8px;
  background: #242e1e;
  border: 1px solid #3d4c33;
  border-radius: 5px;
  font-size: 9px;
  line-height: 1.7;
  color: #d9e5d0;
}
.phone-message strong {
  font-size: 9px;
  font-weight: 500;
  color: #e5bd9f;
}
.phone-message p {
  margin: 6px 0 11px;
  font-size: 9px;
}
.phone-approval {
  background: var(--accent);
  color: #15200d;
  font-size: 8px;
  text-align: center;
  padding: 6px;
  border-radius: 2px;
}
.phone-home {
  width: 35px;
  height: 3px;
  border-radius: 3px;
  background: #75846c;
  margin: 20px auto 0;
}
.connection-label {
  position: absolute;
  left: 17px;
  bottom: 5px;
  display: flex;
  align-items: center;
  gap: 9px;
  color: var(--accent);
  font: 10px var(--mono);
}
.connection-label:before {
  content: "";
  height: 23px;
  width: 23px;
  border: 1px solid #5b6e4d;
  border-top: 0;
  border-right: 0;
  border-radius: 0 0 0 8px;
  position: relative;
  top: -10px;
}
.preview-caption {
  position: absolute;
  right: 0;
  bottom: -40px;
  color: var(--muted);
  font: 9px var(--mono);
}
.agents {
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  padding: 27px 0;
  display: grid;
  grid-template-columns: 160px 1fr;
  gap: 35px;
  align-items: center;
}
.agents-label {
  font: 10px/1.7 var(--mono);
  letter-spacing: 0.8px;
  color: var(--muted);
}
.agent-list {
  display: flex;
  justify-content: space-between;
  gap: 22px;
  flex-wrap: wrap;
  color: #d6dbd1;
  font-size: 16px;
  letter-spacing: -0.3px;
}
.agent-list > span {
  display: inline-flex;
  align-items: center;
  gap: 9px;
}
.agent-list b {
  font-weight: 400;
  font-size: 22px;
  color: #bcc9b3;
}
.agent-list .claude-mark {
  color: #dfb399;
}
.section {
  padding-block: 104px;
}
.section-head {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 60px;
  align-items: end;
  margin-top: 23px;
  margin-bottom: 44px;
}
.eyebrow {
  display: flex;
  align-items: center;
  gap: 17px;
  font: 10px/1.7 var(--mono);
  letter-spacing: 1.4px;
  color: var(--muted);
  text-transform: uppercase;
}
.eyebrow:before {
  content: "";
  width: 24px;
  height: 1px;
  background: currentColor;
}
h2 {
  font-size: clamp(36px, 3.7vw, 52px);
  line-height: 1.18;
  letter-spacing: -2px;
}
h2 em {
  font-family: Georgia, "Times New Roman", serif;
  font-weight: 400;
  color: var(--accent);
}
.section-head > p {
  font-size: 14px;
  color: var(--body);
  max-width: 370px;
  justify-self: end;
}
.feature-grid {
  display: grid;
  grid-template-columns: 1.28fr 1fr;
  border: 1px solid var(--line);
  border-radius: 5px;
  overflow: hidden;
}
.feature-local {
  padding: 35px 38px;
  background: #191e18;
  border-right: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}
.feature-number {
  font: 10px var(--mono);
  letter-spacing: 0.7px;
  color: var(--muted);
  margin-bottom: 20px;
}
h3 {
  font-size: 21px;
  letter-spacing: -0.6px;
  line-height: 1.4;
}
.feature-text {
  font-size: 13px;
  color: var(--body);
  margin-top: 11px;
  max-width: 400px;
}
.route-art {
  position: relative;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 40px 0 27px;
  gap: 22px;
}
.route-art:before {
  content: "";
  height: 1px;
  background: #57644d;
  position: absolute;
  left: 12%;
  right: 12%;
  top: 73px;
}
.route-node {
  position: relative;
  display: flex;
  align-items: center;
  flex-direction: column;
  gap: 15px;
  min-width: 75px;
  color: #c5d3ba;
  font: 9px var(--mono);
}
.route-icon {
  width: 70px;
  height: 66px;
  border: 1px solid #43503a;
  border-radius: 8px;
  display: grid;
  place-items: center;
  background: #20291b;
  box-shadow: 0 0 0 7px #191e18;
}
.route-icon svg {
  width: 29px;
  height: 29px;
  stroke-width: 1.1;
}
.route-node.center .route-icon {
  border-radius: 50%;
  background: var(--accent);
  color: #25331c;
  border-color: var(--accent);
  width: 54px;
  height: 54px;
  margin-block: 6px;
}
.route-node.center .route-icon svg {
  width: 30px;
  height: 30px;
  stroke-width: 1.4;
}
.route-label {
  display: flex;
  justify-content: space-between;
  color: #a8b99b;
  font: 9px var(--mono);
  border-top: 1px solid #34402d;
  padding-top: 15px;
}
.feature-stack {
  display: flex;
  flex-direction: column;
}
.feature-small {
  padding: 30px 34px;
  flex: 1;
}
.feature-small + .feature-small {
  border-top: 1px solid var(--line);
}
.feature-small .feature-number {
  margin-bottom: 12px;
}
.tiny-switcher {
  display: flex;
  gap: 7px;
  align-items: center;
  margin-top: 20px;
  font: 10px var(--mono);
  color: #c5cebe;
}
.tiny-switcher span {
  padding: 7px 10px;
  border: 1px solid #3d4537;
  border-radius: 3px;
}
.tiny-switcher span:first-child {
  background: #26301f;
  color: var(--accent);
  border-color: #4e6340;
}
.device-bits {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 19px;
  color: #b4c1a9;
}
.device-bits svg {
  width: 21px;
  height: 21px;
}
.device-bits span {
  height: 1px;
  width: 30px;
  background: #4e5e43;
}
.feature-aside {
  display: flex;
  justify-content: space-between;
  gap: 20px;
  margin-top: 18px;
  color: var(--muted);
  font: 10px/1.7 var(--mono);
}
.install-wrap {
  background: var(--paper);
  color: #20271c;
  position: relative;
  border-block: 1px solid #b4bea9;
  color-scheme: light;
}
.install-wrap .container {
  padding-block: 85px;
  display: grid;
  grid-template-columns: 1fr 1.12fr;
  gap: 100px;
}
.install-wrap .eyebrow {
  color: #54634b;
}
.install-wrap h2 {
  margin-top: 23px;
}
.install-wrap h2 em {
  color: #566e40;
}
.install-intro {
  font-size: 14px;
  color: #525f49;
  max-width: 335px;
  margin: 23px 0 26px;
}
.install-checks {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin: 19px 0 0;
  font: 10px var(--mono);
  color: #57644d;
}
.install-checks span:before {
  content: "✓";
  margin-right: 6px;
}
.install-wrap .text-link:hover {
  color: #2d481d;
}
.install-panel {
  background: #171c16;
  color: #e1e9da;
  border: 1px solid #3c4834;
  border-radius: 7px;
  box-shadow: 0 16px 28px #25301a13;
  align-self: center;
  overflow: hidden;
  min-width: 0;
  color-scheme: dark;
}
.terminal-bar {
  padding: 14px 19px;
  border-bottom: 1px solid #394231;
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: #aebba3;
  font: 9px var(--mono);
}
.terminal-bar > span {
  display: flex;
  align-items: center;
  gap: 9px;
}
.terminal-bar .dot {
  width: 5px;
  height: 5px;
}
.os-tabs {
  display: flex;
  gap: 6px;
  padding: 15px 18px 0;
}
.os-tabs button {
  border: 1px solid transparent;
  border-radius: 3px;
  background: transparent;
  color: #b6c2ac;
  font-size: 12px;
  min-height: 35px;
  padding: 0 15px;
}
.os-tabs button[aria-selected="true"] {
  background: #34412b;
  color: #e6f4d9;
  border-color: #4c5e3f;
}
.install-content {
  padding: 23px;
}
.step-label {
  font: 9px var(--mono);
  letter-spacing: 1px;
  color: #b9c8ad;
  margin-bottom: 13px;
}
.command-box {
  background: #0e140c;
  border: 1px solid #37462d;
  border-radius: 4px;
  padding: 15px;
  min-width: 0;
}
.command-box code {
  display: block;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: 11px/1.9 var(--mono);
  color: #d7ecc7;
}
.command-box code:before {
  content: "$ ";
  color: #8daa75;
}
.command-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 17px;
  color: #b5c6a8;
  font: 9px/1.5 var(--mono);
}
.copy {
  background: #283620;
  color: #dfefd3;
  border: 1px solid #4e6440;
  border-radius: 3px;
  padding: 8px 11px;
  font-size: 10px;
  white-space: nowrap;
}
.copy:hover {
  background: #3d4f31;
}
.step-two {
  border-top: 1px solid #35402d;
  margin-top: 24px;
  padding-top: 21px;
}
.step-two > p:last-child {
  font-size: 12px;
  color: #bbc8b0;
  line-height: 1.9;
}
.step-two code {
  font: 11px var(--mono);
  color: #e0ecd6;
}
.install-link {
  text-decoration: underline;
  text-underline-offset: 3px;
  color: #e4f0db;
}
.download-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-top: 23px;
  font-size: 10px;
  color: #bfceb2;
}
.download-row a {
  border-bottom: 1px solid #7d936a;
  padding-bottom: 3px;
}
.download-row span {
  font: 9px var(--mono);
  color: #a8bc99;
}
.faq {
  display: grid;
  grid-template-columns: 0.8fr 1.2fr;
  gap: 100px;
  border-bottom: 1px solid var(--line);
}
.faq h2 {
  margin-top: 22px;
}
.faq-intro {
  font-size: 13px;
  color: var(--muted);
  max-width: 240px;
  margin-top: 20px;
}
.faq details {
  border-bottom: 1px solid var(--line);
}
.faq details:first-child {
  border-top: 1px solid var(--line);
}
.faq summary {
  list-style: none;
  cursor: pointer;
  padding: 23px 35px 23px 0;
  font-size: 14px;
  position: relative;
  line-height: 1.5;
}
.faq summary::-webkit-details-marker {
  display: none;
}
.faq summary:after {
  content: "+";
  position: absolute;
  right: 3px;
  top: 21px;
  color: var(--accent);
  font-size: 20px;
  font-weight: 300;
}
.faq details[open] summary:after {
  content: "−";
}
.faq details p {
  font-size: 13px;
  color: var(--body);
  padding: 0 30px 23px 0;
}
.closing {
  padding-block: 68px 64px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 40px;
}
.closing h2 {
  font-size: clamp(38px, 4.5vw, 64px);
}
.closing p {
  font-size: 14px;
  color: var(--body);
  margin-top: 18px;
}
.closing-end {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
}
.closing-end .mono {
  font-size: 9px;
  color: var(--muted);
}
.footer {
  border-top: 1px solid var(--line);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 25px;
  padding-block: 24px 30px;
  color: var(--muted);
  font-size: 10px;
}
.footer-brand {
  display: flex;
  align-items: center;
  gap: 11px;
}
.footer-brand svg {
  width: 23px;
  height: 23px;
}
.footer-links {
  display: flex;
  gap: 24px;
}
.toast {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translate(-50%, 20px);
  width: max-content;
  max-width: calc(100% - 40px);
  background: var(--paper);
  color: var(--bg);
  padding: 14px 20px;
  border: 1px solid #b3c6a4;
  border-radius: 5px;
  font-size: 13px;
  line-height: 1.6;
  box-shadow: 0 12px 40px #0006;
  opacity: 0;
  visibility: hidden;
  transition:
    opacity 0.2s,
    transform 0.2s;
  z-index: 10;
}
.toast.visible {
  opacity: 1;
  visibility: visible;
  transform: translate(-50%, 0);
}
@media (min-width: 1600px) {
  .hero-grid {
    padding-block: 82px 100px;
  }
  .hero h1 {
    font-size: 94px;
  }
  .hero-intro {
    font-size: 16px;
  }
  .workspace-body {
    min-height: 370px;
  }
  .ws-conversation {
    padding-top: 28px;
  }
}
@media (max-width: 1150px) {
  .container {
    width: calc(100% - 72px);
  }
  .hero-grid {
    gap: 30px;
    grid-template-columns: 0.85fr 1.1fr;
    padding-block: 65px 80px;
  }
  .hero h1 {
    font-size: 70px;
    letter-spacing: -4px;
  }
  .hero-intro {
    font-size: 14px;
  }
  .hero-actions {
    gap: 18px;
  }
  .hero-actions .button {
    gap: 20px;
    padding-inline: 16px;
  }
  .hero-actions .text-link {
    font-size: 12px;
  }
  .workspace-body {
    grid-template-columns: 115px 1fr;
  }
  .ws-sidebar {
    padding: 17px 8px;
  }
  .ws-brand {
    font-size: 11px;
  }
  .ws-label {
    font-size: 7px;
  }
  .ws-host {
    font-size: 9px;
    gap: 6px;
    padding-inline: 4px;
  }
  .ws-top {
    padding-inline: 12px;
  }
  .ws-conversation {
    padding: 18px 13px 12px;
  }
  .phone {
    width: 145px;
    right: -15px;
  }
  .phone-island {
    left: 52px;
  }
  .connection-label {
    font-size: 9px;
    left: 0;
  }
  .agent-list {
    font-size: 14px;
    gap: 18px;
  }
  .agents {
    grid-template-columns: 145px 1fr;
    gap: 20px;
  }
  .agent-list b {
    font-size: 19px;
  }
  .install-wrap .container {
    gap: 55px;
  }
  .faq {
    gap: 60px;
  }
  .nav-links {
    gap: 22px;
  }
}
@media (max-width: 900px) {
  .container {
    width: calc(100% - 56px);
  }
  .nav {
    height: 76px;
  }
  .nav-links {
    gap: 20px;
    font-size: 12px;
  }
  .nav-links a:last-child,
  .nav-login {
    display: none;
  }
  .hero-grid {
    grid-template-columns: 1fr 1fr;
    gap: 25px;
    padding-top: 60px;
  }
  .hero h1 {
    font-size: 60px;
    letter-spacing: -3px;
  }
  .hero h1 em {
    letter-spacing: -3px;
  }
  .hero-actions {
    align-items: flex-start;
    flex-direction: column;
    gap: 18px;
  }
  .hero-art {
    margin-top: 20px;
  }
  .workspace-body {
    grid-template-columns: 1fr;
    min-height: 330px;
  }
  .ws-sidebar {
    display: none;
  }
  .phone {
    width: 132px;
    right: -10px;
    bottom: -22px;
    padding: 7px;
    border-radius: 20px;
  }
  .phone-screen {
    min-height: 215px;
    padding: 8px 7px;
  }
  .phone-island {
    left: 47px;
    top: 15px;
    width: 31px;
  }
  .phone-time {
    font-size: 7px;
  }
  .phone-title {
    font-size: 9px;
  }
  .phone-message {
    padding: 9px 6px;
    font-size: 8px;
  }
  .phone-message strong,
  .phone-message p {
    font-size: 8px;
  }
  .phone-approval {
    font-size: 7px;
  }
  .connection-label {
    max-width: 180px;
    bottom: 1px;
    font-size: 8px;
  }
  .preview-caption {
    bottom: -48px;
    font-size: 8px;
  }
  .agents {
    grid-template-columns: 1fr;
    gap: 19px;
  }
  .agents-label br {
    display: none;
  }
  .agent-list {
    justify-content: space-between;
    gap: 18px;
    font-size: 14px;
  }
  .section {
    padding-block: 75px;
  }
  .section-head {
    gap: 30px;
  }
  h2 {
    font-size: 38px;
  }
  .section-head > p {
    font-size: 13px;
  }
  .feature-local {
    padding: 29px 25px;
  }
  .feature-small {
    padding: 25px;
  }
  .route-art {
    gap: 10px;
  }
  .route-node {
    min-width: 60px;
    font-size: 8px;
  }
  .route-icon {
    width: 60px;
    height: 66px;
  }
  h3 {
    font-size: 19px;
  }
  .feature-text {
    font-size: 12px;
  }
  .feature-aside {
    font-size: 9px;
  }
  .install-wrap .container {
    gap: 35px;
    padding-block: 70px;
  }
  .install-intro {
    font-size: 13px;
  }
  .install-content {
    padding: 20px;
  }
  .os-tabs {
    padding-inline: 14px;
  }
  .faq {
    gap: 45px;
    grid-template-columns: 0.8fr 1.2fr;
  }
  .faq summary {
    font-size: 13px;
  }
}
@media (max-width: 700px) {
  .container {
    width: calc(100% - 40px);
  }
  .nav {
    height: 72px;
    gap: 16px;
  }
  .brand {
    font-size: 21px;
  }
  .brand svg {
    width: 29px;
    height: 29px;
  }
  .brand sup {
    display: none;
  }
  .nav-links {
    display: none;
  }
  .nav-end .button {
    min-height: 36px;
    font-size: 11px;
    padding-inline: 12px;
    gap: 13px;
  }
  .hero {
    padding-top: 22px;
  }
  .hero-index {
    font-size: 9px;
    letter-spacing: 0.6px;
  }
  .hero-index > span:last-child {
    display: none;
  }
  .hero-grid {
    grid-template-columns: 1fr;
    padding: 38px 0 73px;
    gap: 45px;
  }
  .hero h1 {
    font-size: clamp(56px, 11.8vw, 76px);
    line-height: 1.04;
    letter-spacing: -3px;
  }
  .hero h1 br:first-of-type {
    display: initial;
  }
  .hero h1 em {
    letter-spacing: -2.8px;
  }
  .hero-intro {
    font-size: 14px;
    max-width: 390px;
    margin: 22px 0;
  }
  .hero-actions {
    flex-direction: row;
    align-items: center;
    gap: 24px;
  }
  .hero-actions .text-link {
    font-size: 12px;
  }
  .hero-actions .button {
    min-height: 47px;
    font-size: 13px;
    padding-inline: 17px;
    gap: 24px;
  }
  .hero-note {
    font-size: 10px;
    margin-top: 17px;
  }
  .hero-art {
    width: calc(100% - 20px);
    max-width: 530px;
    margin: 7px 20px 0 0;
    padding-top: 34px;
    padding-bottom: 40px;
  }
  .hero-art:before {
    inset: 0 -5px;
  }
  .workspace-body {
    grid-template-columns: 1fr;
    min-height: 350px;
  }
  .ws-sidebar {
    display: none;
  }
  .ws-top {
    font-size: 8px;
    padding: 12px 10px;
    min-height: 39px;
  }
  .ws-top > span:last-child {
    display: none;
  }
  .ws-conversation {
    padding: 20px 17px 12px;
  }
  .user-message {
    font-size: 10px;
    padding: 10px 12px;
    margin-left: 30px;
    margin-bottom: 18px;
    max-width: 270px;
  }
  .ws-conversation p {
    font-size: 11px;
    max-width: 290px;
  }
  .file-change {
    font-size: 9px;
    padding-inline: 10px;
    gap: 8px;
  }
  .code-lines {
    font-size: 9px;
    padding-inline: 10px;
  }
  .ws-composer {
    margin-inline: 10px;
    font-size: 9px;
  }
  .composer-tools {
    font-size: 7px;
  }
  .windowbar {
    padding: 11px 10px;
    font-size: 8px;
  }
  .windowbar > span:last-child {
    font-size: 7px;
  }
  .phone {
    right: -19px;
    bottom: -10px;
    width: 132px;
  }
  .connection-label {
    font-size: 8px;
    bottom: 0;
    max-width: none;
  }
  .preview-caption {
    bottom: -34px;
    font-size: 8px;
    left: 0;
    right: auto;
  }
  .agents {
    padding-block: 23px;
    gap: 18px;
  }
  .agents-label {
    font-size: 9px;
  }
  .agent-list {
    justify-content: flex-start;
    column-gap: 24px;
    row-gap: 16px;
    font-size: 14px;
  }
  .agent-list b {
    font-size: 20px;
  }
  .section {
    padding-block: 64px;
  }
  .eyebrow {
    font-size: 9px;
    letter-spacing: 1px;
    gap: 12px;
  }
  .eyebrow:before {
    width: 19px;
  }
  .section-head {
    grid-template-columns: 1fr;
    gap: 20px;
    margin-top: 20px;
    margin-bottom: 30px;
  }
  h2 {
    font-size: 36px;
    letter-spacing: -1.4px;
  }
  .section-head > p {
    justify-self: start;
    font-size: 13px;
    max-width: 360px;
  }
  .feature-grid {
    grid-template-columns: 1fr;
  }
  .feature-local {
    border-right: 0;
    border-bottom: 1px solid var(--line);
    padding: 25px;
  }
  .feature-text {
    font-size: 13px;
  }
  .route-art {
    padding-block: 30px 25px;
    justify-content: space-around;
    gap: 15px;
  }
  .route-art:before {
    top: 63px;
  }
  .route-node {
    font-size: 9px;
    min-width: 70px;
  }
  .route-icon {
    width: 66px;
  }
  .feature-small {
    padding: 25px;
  }
  .feature-number {
    font-size: 9px;
  }
  .feature-aside {
    flex-direction: column;
    gap: 4px;
    font-size: 9px;
    margin-top: 15px;
  }
  .install-wrap .container {
    display: grid;
    grid-template-columns: 1fr;
    padding-block: 56px;
    gap: 32px;
  }
  .install-wrap h2 {
    font-size: 39px;
  }
  .install-intro {
    font-size: 13px;
    max-width: 360px;
    margin: 20px 0;
  }
  .install-checks {
    font-size: 9px;
  }
  .install-panel {
    width: 100%;
  }
  .install-content {
    padding: 21px 18px;
  }
  .terminal-bar {
    padding-inline: 17px;
  }
  .os-tabs {
    gap: 4px;
    padding-left: 14px;
  }
  .os-tabs button {
    min-height: 38px;
    font-size: 12px;
    padding-inline: 14px;
  }
  .command-box {
    padding: 13px;
  }
  .command-box code {
    font-size: 10px;
  }
  .command-bottom {
    font-size: 8px;
    gap: 9px;
  }
  .step-two > p:last-child {
    font-size: 11px;
  }
  .download-row {
    font-size: 9px;
    gap: 12px;
  }
  .download-row span {
    font-size: 8px;
  }
  .faq {
    grid-template-columns: 1fr;
    gap: 28px;
  }
  .faq h2 {
    font-size: 36px;
  }
  .faq-intro {
    font-size: 13px;
    max-width: 330px;
    margin-top: 14px;
  }
  .faq summary {
    font-size: 13px;
    padding-block: 22px;
  }
  .faq details p {
    font-size: 12px;
    padding-right: 18px;
  }
  .closing {
    flex-direction: column;
    align-items: flex-start;
    gap: 28px;
    padding-block: 52px;
  }
  .closing h2 {
    font-size: 43px;
    letter-spacing: -1.7px;
  }
  .closing p {
    font-size: 13px;
    max-width: 300px;
    margin-top: 16px;
  }
  .closing-end {
    align-items: flex-start;
    gap: 12px;
  }
  .footer {
    flex-direction: column;
    align-items: flex-start;
    gap: 20px;
    font-size: 9px;
    padding-block: 23px;
  }
  .footer-links {
    gap: 22px;
  }
  .toast {
    font-size: 12px;
  }
}
@media (max-width: 370px) {
  .container {
    width: calc(100% - 32px);
  }
  .brand {
    font-size: 20px;
    gap: 7px;
  }
  .brand svg {
    width: 27px;
    height: 27px;
  }
  .nav-end .button {
    gap: 10px;
    padding-inline: 10px;
    font-size: 10px;
  }
  .hero h1 {
    font-size: 54px;
    letter-spacing: -2.8px;
  }
  .hero h1 em {
    letter-spacing: -2.5px;
  }
  .hero-intro {
    font-size: 13px;
  }
  .hero-actions {
    gap: 18px;
  }
  .hero-actions .button {
    font-size: 12px;
    gap: 16px;
    padding-inline: 13px;
  }
  .hero-actions .text-link {
    font-size: 11px;
    gap: 8px;
  }
  .workspace-body {
    grid-template-columns: 1fr;
    min-height: 350px;
  }
  .ws-sidebar {
    display: none;
  }
  .ws-conversation {
    padding-inline: 15px;
  }
  .ws-top {
    padding-inline: 15px;
    font-size: 9px;
  }
  .ws-conversation p {
    font-size: 11px;
  }
  .user-message {
    font-size: 10px;
  }
  .hero-art {
    width: calc(100% - 16px);
    margin-right: 16px;
  }
  .phone {
    width: 124px;
    right: -15px;
    bottom: -12px;
  }
  .phone-island {
    left: 43px;
  }
  .phone-screen {
    padding-inline: 6px;
  }
  .connection-label {
    font-size: 7px;
    gap: 6px;
  }
  .connection-label:before {
    width: 12px;
  }
  .preview-caption {
    font-size: 7px;
  }
  .agent-list {
    column-gap: 20px;
    font-size: 13px;
  }
  .agent-list b {
    font-size: 18px;
  }
  .feature-local,
  .feature-small {
    padding: 22px;
  }
  .route-node {
    min-width: 56px;
    font-size: 8px;
  }
  .route-icon {
    width: 55px;
    height: 60px;
  }
  .route-node.center .route-icon {
    width: 47px;
    height: 47px;
  }
  .route-art:before {
    top: 60px;
  }
  .route-label {
    font-size: 8px;
  }
  .install-content {
    padding-inline: 14px;
  }
  .os-tabs {
    padding-inline: 10px;
  }
  .os-tabs button {
    padding-inline: 13px;
  }
  .command-box {
    padding: 11px;
  }
  .command-box code {
    font-size: 9px;
  }
  .copy {
    font-size: 9px;
    padding: 7px;
  }
  .download-row {
    font-size: 8px;
    gap: 8px;
  }
  .download-row span {
    font-size: 7px;
  }
}
@media (prefers-reduced-motion: reduce) {
  html {
    scroll-behavior: auto;
  }
  *,
  *:before,
  *:after {
    animation: none !important;
    transition: none !important;
  }
  .button:hover {
    transform: none;
  }
}
`;
