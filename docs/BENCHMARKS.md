# GravityHub Benchmarks & Compliance Report (v6 SOTA)

All server/engine metrics below were collected on `--release` builds (`opt-level = 3`, thin LTO, stripped symbols) using `.\target\release\gravity-harness.exe --all` (receipt saved to `harness/results/latest-benchmark.json`), complemented by live Chromium Playwright scroll-frame, REST latency, and E2E chaos verification (`scratch/qa_e2e_v6.py`, `scratch/qa_chaos_v6.py`).

For the full SOTA 2026 performance engineering architecture (SQLite WAL & `mmap_size`, SIMD `memchr` + zero-copy `Cow` parser, byte-prefix `transcript_full.jsonl` diff enrichment, pre-serialized `Arc<str>` fan-out, `TCP_NODELAY`, `LazyAccordion` zero-hidden-DOM scroll physics, `useSmartAutoScroll` 120fps rAF sync, and Vite code-splitting), see [PERFORMANCE_SOTA.md](PERFORMANCE_SOTA.md).

## Environment & Hardware

- **Timestamp**: `2026-11-25T19:28:05Z`
- **OS / Arch**: Windows `x86_64`
- **CPU**: 8 logical cores
- **Rust toolchain**: `1.97.1-x86_64-pc-windows-msvc`
- **Antigravity CLI**: `agy 1.5.17`
- **Release single-binary size**: **`8.54 MB`** (`8,955,392` bytes, `target/release/gravity-hub.exe`, includes code-split React 19 PWA + offline `Inter` & `JetBrains Mono` fonts + 14-language `highlight.js` + client-side `uqr` QR encoder)
- **Live running server idle RSS (`gravity-hub.exe`)**: **`15.39 MB`**
- **Frontend main bundle (code-split)**: **`111.52 kB`** (`29.31 kB` gzip; down 4.9× from `546.65 kB` before code-splitting; `SettingsModal`, `CustomizationsView`, `MobilePairModal` lazy-loaded)

## 1. Before vs After Measured SOTA Speedups

| Optimization Target | Baseline | v6 SOTA | Measured Delta |
| --- | --- | --- | --- |
| SQLite summary scan P50 (`scan_all_sessions`) | `7.35 ms` (v4) | **`2.00 ms`** (min `1.87 ms`) | **3.68× faster** |
| Real vault JSONL parse + exact full-diff enrichment (`16.25 MB`, 60 files) | `155.12 MB/s` (v4, no full diff) | **`164.37 MB/s`** (with exact `+N -M`) | **+6.0% faster + exact diffs** |
| Real session O(1) incremental cache (`2,491` items, `42207aaa`) | `18.86 ms` (cold) | **`2.22 ms`** (warm P50) | **8.51× faster** |
| Zero-copy EventBus fan-out (`25` clients × `1,000` events) | per-client JSON | **`3.17 ms` (`7.889M deliv/s`)** | **0 dropped, 1× serialize** |
| WebSocket loopback RTT P50 / P95 (`TCP_NODELAY`) | `115.1 µs` / `169.8 µs` (v4) | **`73.2 µs`** / **`90.2 µs`** | **-36.4% / -46.9% latency** |
| WebSocket sustained round-trip throughput | `8,034.72 msgs/s` (v4) | **`13,033.36 msgs/s`** | **+62.2% throughput** |
| 2,491-item scroll frame-time P95 / Max (`LazyAccordion`) | `96.5 ms` / `121.8 ms` (`10` long frames) | **`20.3 ms`** / **`22.9 ms`** (**`0` long frames**) | **4.75× P95 / 5.32× peak win** |
| Frontend main JS chunk (Vite manualChunks + React.lazy) | `546.65 kB` (`162.09 kB` gzip) | **`111.52 kB`** (**`29.31 kB` gzip**) | **4.90× smaller initial JS** |

## 2. Live REST API P50 Latencies (10 Runs Each Under Live Daemon)

| Endpoint | P50 Latency | Max Latency | Payload |
| --- | --- | --- | --- |
| `GET /api/settings` (SQLite WAL) | **`0.86 ms`** | `1.26 ms` | `160 B` |
| `GET /api/workspace/git` (zero-subprocess `.git/HEAD`) | **`1.11 ms`** | `1.36 ms` | `62 B` |
| `GET /api/health` | **`1.25 ms`** | `64.58 ms` | `221 B` |
| `GET /api/projects` (SQLite + `~/.gemini/config/projects`) | **`2.24 ms`** | `2.88 ms` | `7,599 B` |
| `GET /api/workspace/files?q=App` (bounded BFS walker) | **`5.56 ms`** | `19.71 ms` | `132 B` |
| `GET /api/customizations` (76 skills + plugins + MCP + hooks + rules) | **`13.06 ms`** | `16.37 ms` | `32,241 B` |

## 3. Security, Contrast, Live E2E & Chaos Gates

| Check | Result |
| --- | --- |
| Axum pre-extractor `auth_middleware` on all protected `/api/*` routes (incl. malformed `PUT` -> `401`, zero `422` leak) | **PASS** |
| Unauthenticated HTTP / bad Bearer / unauthenticated WS / path traversal / `HttpOnly` cookie / zero `unsafe` | **6 / 6 PASS** |
| Design Lab WCAG 2.1 sRGB contrast audit (`Obsidian` + `Paper` themes) | **24 / 24 PASS** |
| 12-stage Playwright E2E across `1440×900`, `834×1024`, `390×844` (New Chat, `/`, `@`, Customizations, Settings, QR, Exact Diffs, Changes Panel, Back/Forward, Live CLI Chat + Cancel, Reload) | **12 / 12 PASS (0 console errors, 0 failed requests, 0 overflow)** |
| 5-stage Deep Chaos E2E (401 auth on all v6 routes, real PNG thumbnail upload, SQLite WAL settings reload persistence, 2,491-item scroll FPS = `0` long frames, real live `Turbo` file mutation on disk) | **5 / 5 PASS** |

## 4. Real Local Vault, Scale Stress & ACP Benchmarks

- **Real Local Dataset**: `14` conversations, `60` `transcript.jsonl` files totaling **`17,035,373` bytes (`16.25 MB`)** and **`9,198` lines** (`100.0%` parsed, `0` errors).
- **Synthetic Scale Stress (`10,000` JSONL lines, `3.64 MB`)**: **`36.19 ms`** (**`100.47 MB/s`**, `0` errors).
- **Live `agy acp 1.5.17`**: Cold `init+list` (`14` sessions) **`1,817.80 ms`**, warm multiplexed `session/resume` **`35.43 ms`** (`0` errors, **~51× faster** than cold spawn).
