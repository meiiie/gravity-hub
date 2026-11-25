# Antigravity Remote Control — Extracted Design Spec (`lab/style-research`)

Captured via sanctioned read-only inspection of official Google Antigravity Remote Control (`antigravity.google.com`) and side-by-side live reference (`media_1795628724016_cf841b27.jpg` + `media_1795627022439_24b3d50f.jpg`) following the deterministic spec-before-build discipline (`ai-website-cloner-template`).

## 1. Extracted Official Tokens (Dark Mode)

| Role | Official Antigravity Value | GravityHub v4 CSS Token |
| --- | --- | --- |
| Primary Canvas | `--seed-bg: #101010` | `--bg-canvas: #101010` |
| Sidebar Surface | `--mat-sys-surface-container-lowest: #0e0e0e` / `#131314` | `--bg-sidebar: #131314` |
| Elevated Card / Popover | `--mat-sys-surface-container-low: #1b1b1b` / `#1e1f20` | `--bg-elevated: #1b1b1d` |
| Active Row Pill | `--mat-sys-surface-container: #1e1f20` + subtle hairline | `--bg-active: #1e1f22` |
| Hover Overlay | `hsla(0, 0%, 100%, 0.08–0.10)` | `--bg-hover: rgba(255, 255, 255, 0.06)` |
| Primary Ink | `--mat-sys-on-surface: #e3e3e3` | `--ink-primary: #e8e8ea` |
| Body Prose Ink | `--seed-fg: #cccccc` / `#d4d4d8` | `--ink-body: #d6d6da` |
| Secondary / Variant Ink | `--mat-sys-on-surface-variant: #c4c7c5` / `#9c9ca6` | `--ink-secondary: #9a9aa2` |
| Muted Metadata Ink | `color-mix(#ccc 50%, #101010)` (`#6e6e6e`..`#7e7e86`) | `--ink-muted: #7c7c84` |
| Accent Link / Code Tint | `--mat-sys-primary: #a8c7fa` | `--link: #8ab4f8`, `--ink-code-inline: #a8c7fa` |
| Hairline Border | `color-mix(#ccc 5%, var(--card))` / `rgba(255,255,255,0.08)` | `--border-subtle: rgba(255, 255, 255, 0.08)` |
| Radii Scale | `4px / 6px / 8px / 12px / 16px` | `--ga-radius-sm..xl` |
| Control Heights | `24px (xs) / 28px (sm) / 32px (md)` | Applied across header/sidebar/composer |

## 2. Layout & Component Parity Checklist

1. **Sidebar (`264px` desktop / full-screen mobile inbox)**:
   - Compact top bar (`44px`): Brand wordmark + Collapse button + Search (`Ctrl+K`) button (no bulky permanent search box eating vertical space).
   - Quick action row: `+ New Conversation` (creates a new session in active or most recent project).
   - `Projects` section header with right-aligned micro-tools: Active-only filter toggle (`● N`), Pin Folder (`📁+`), Sync (`↻`).
   - Clean monochrome outline `Folder` icon per project (no heavy square monogram tiles); session rows locked to one vertical rail, active row in bordered pill (`#1e1f22`), running rows display 2×2 pulsing matrix on the right.
   - Footer: `Kết nối QR` / Theme switch row + **Host Device Pill** (`● <HOSTNAME> ▾`) displaying real live host identity, sync health dot, and `agy` version.
2. **Top Header (`44px`)**:
   - Crisp `Project / Session Title` breadcrumb on left; copy path, Inspector/Steps drawer, QR Pair, and Theme controls on right.
3. **Open-Canvas Timeline**:
   - `#101010` canvas, `#1b1b1e` user bubble with interactive `@[path]` file mention pills.
   - Quiet `Worked for Xs ›` + interactive `○ done/total steps` checklist pill, inline `Started ✓ <Subagent>` cards, borderless inline code chips (`#a8c7fa` / `#c9d6e5`), syntax-highlighted code blocks + unified diff viewer, specular **Shine** sweep on live `update_focus` text, minimal single footer at turn end.
4. **Composer**:
   - Elevated `#161618` `16px`-radius container; bottom left `+` attach + paired `Model` (bright) + `Effort` (muted); bottom right `🛡️ Mode ▾`, Context Ring, native Web Speech API **Voice Dictation (`🎙️`)**, and crisp circular Send (`→`) / Stop (`■`) button.
