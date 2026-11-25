# GravityHub v6 — 100% Antigravity Remote Control Parity & SOTA 2026 Master Spec

## 1. Visual & Interaction Surface Inventory (Derived from Official Antigravity Screenshots & Local Config)

| Surface / Subsystem | Official Antigravity Reference | GravityHub v6 Deliverable |
| --- | --- | --- |
| **Sidebar (`268px` desktop / full-screen mobile)** | Wordmark/emblem + Collapse + Back/Forward (`← →`) + Search (`🔍`), `+ New Conversation`, `Customizations`, `Projects` (incl. empty `CLI Project` with `"No conversations yet"`), `Settings`, `● desktop-pllo4hg ▾` | 1:1 layout + working history stack + real `~/.gemini/config/projects/*.json` discovery + per-project `+` & `⋮` menu |
| **New Conversation Canvas** | Centered monochrome stylized emblem + `"Hey <Name>, what should we build today?"` + Double-Deck Composer (`This Computer`, `CLI Project`, `Local Checkout` top tray + inner input box) | `NewConversationView.tsx` + `DoubleDeckComposer` creating session + applying Model/Effort/Permissions + sending prompt atomically |
| **Local Permissions Popover** | `Local Permissions` header, full unwrapped descriptions, per-mode icons, `Request Review` / `Default` / `Accept edits` / `Auto` / `Plan` / `Turbo [Default]` | Real `Turbo` auto-approve in `gravity-core` + `Request Review` strict mode + full unwrapped descriptions |
| **Model & Thinking Effort** | Unified `Gemini 4 Neon  Extra High ▾` trigger opening Thinking Effort segmented bar + Model list | Single unified popover on desktop, drag-handle bottom sheet on mobile |
| **`@` Mention & `/` Slash Autocomplete** | Type `@` to browse project files, type `/` for ACP commands + installed skills | Live `GET /api/workspace/files` fuzzy walker + merged ACP commands & `~/.gemini/config/skills` |
| **Expanded Phase Activity** | `update_focus` phase header + duration + `done/total steps`, color-coded file badges (`JS`, `TS`, `A`, `</> `, `S`, `RS`, `GO`, `PY`), exact `+N -M` diffs, `#L1-128`, `Thought process (N)` | Rust `transcript_full.jsonl` byte-prefix diff enrichment for exact `+N -M` on large `write_file` + `edit_file` calls |
| **Header Right Actions & Changes Panel** | Breadcrumb on left; Changes/Diffs (`+files`), Inspector/Outline, More (`⋮`), Theme/Profile on right | Two-tab right panel: **Changes** (all session file diffs with `+N -M`) + **Info & Outline** |
| **Customizations View** | Sidebar `Customizations` displaying installed skills, plugins, MCP, hooks, global rules | Live `GET /api/customizations` read-only inspector of `~/.gemini/config/` |
| **Settings Modal** | Two-pane dark Settings modal (`General`, `Appearance`, `Permissions`, `Remote Control (QR)`, `Shortcuts`, `Performance`) with iOS toggles | `SettingsModal.tsx` persisted to SQLite WAL (`GET/PUT /api/settings`) |
| **Scroll & 120fps Streaming Physics** | Never fights user scroll-up; instantaneous stick-to-bottom while pinned; zero layout jitter | `useSmartAutoScroll` synced to `requestAnimationFrame` token flush + `overflow-anchor` + `content-visibility: auto` |

## 2. Non-Negotiable Quality & Performance Invariants
- `#![forbid(unsafe_code)]` across all Rust workspace crates.
- Zero regression on `--release` benchmarks: SQLite P95 < 10 ms, JSONL parser > 150 MB/s, WS RTT P50 < 120 µs, EventBus fan-out > 5M deliveries/s, live idle RSS < 25 MB.
- `24/24` WCAG 2.1 sRGB contrast pass in `lab/color-lab/color-audit.py`.
- `0` console errors, `0` failed HTTP requests, `0` horizontal overflow across `1440×900`, `834×1024`, and `390×844`.
- Full real E2E verification inside the user-authorized `CLI Project` sandbox without mutating any production user conversations.
