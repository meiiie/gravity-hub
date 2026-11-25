# Web PWA (`web/`)

## Purpose
Responsive Mobile + Desktop PWA for GravityHub, compiled via Vite and embedded into `gravity-hub.exe` via `rust-embed`.

## Architecture
- `../lab/tokens/tokens.css`: Single source of truth for Obsidian (dark) and Paper (light) WCAG AA/AAA audited tokens.
- `src/domain/turn-grouping.ts`: Pure domain logic grouping raw `TimelineItem[]` into structured `ConversationTurn[]` with paired tool calls + outputs and concise Vietnamese action summaries.
- `src/hooks/useTheme.ts`: Persistent `dark` / `light` theme controller syncing `data-theme` and `<meta name="theme-color">`.
- `src/components/`:
  - `Sidebar.tsx`: Project monogram tree, `Tất cả` / `Đang chạy` segmented filter, `Ctrl+K` trigger, theme switch, QR Pair modal trigger.
  - `TopBar.tsx`: Breadcrumb header, mobile back navigation, copyable workspace path, Inspector toggle.
  - `TurnTimeline.tsx`: Open-canvas assistant prose, soft user prompt bubbles, smooth CSS-grid inline activity rail, live streaming shimmer, interactive approval cards.
  - `MarkdownView.tsx`: Sanitized GFM rendering (`marked` + `DOMPurify`) with copyable fenced code blocks.
  - `Composer.tsx`: Auto-growing prompt input, image paste/upload, live ACP `/` slash-command menu, custom popover / mobile bottom-sheet selectors (Model / Thinking / Mode), context usage ring.
  - `InspectorDrawer.tsx`: Right-side session telemetry & clickable turn outline.
  - `CommandPalette.tsx`: `Ctrl/Cmd+K` instant switcher and actions.
  - `MobilePairModal.tsx`: Client-side SVG QR code generator (`uqr`) with live editable tunnel origin.

## Rules
- Never put tokens in URL query strings; always strip `#token=` via `history.replaceState` before calling `POST /api/auth/pair`.
- Keep all styling driven by CSS variables from `lab/tokens/tokens.css` so dark and light modes stay in parity.
- Keep zero external font/CDN dependencies (local `@fontsource/be-vietnam-pro` + `@fontsource/jetbrains-mono` bundled offline).
