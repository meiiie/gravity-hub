# GravityHub Benchmarks & Compliance Report

All metrics below were collected on `--release` builds (`opt-level = 3`, thin LTO, stripped symbols) using `cargo run --release -p gravity-harness -- --all` and saved to `harness/results/latest-benchmark.json`.

## Environment & Hardware

- **Timestamp**: `2026-11-25T17:13:45Z`
- **OS / Arch**: Windows `x86_64`
- **CPU**: 8 logical cores
- **Rust toolchain**: `1.97.1-x86_64-pc-windows-msvc`
- **Antigravity CLI**: `agy 1.5.17`
- **Release binary size**: `7.91 MB` (`8,289,280` bytes, `target/release/gravity-hub.exe`, includes bundled React 19 PWA + offline `Inter` (134/134 Vietnamese glyphs verified) & `JetBrains Mono` fonts + 14-language `highlight.js` + client-side QR encoder)
- **Measured process RSS (full harness + Tokio + SQLite + Reqwest + WS)**: `25.42 MB`

## 1. Security, Contrast & Multi-Viewport Quality Gates

| Check | Result |
| --- | --- |
| Unauthenticated `GET /api/projects` rejected with `401` | PASS |
| Invalid Bearer token rejected with `401` | PASS |
| Unauthenticated `WS /ws` upgrade rejected | PASS |
| Pairing `POST /api/auth/pair` sets `HttpOnly; SameSite=Strict` cookie | PASS |
| Path traversal session ID (`../secret`) rejected (`400`/`404`) | PASS |
| Zero `unsafe` blocks/functions in `crates/` (`#![forbid(unsafe_code)]`) | PASS |
| Design Lab WCAG 2.1 sRGB contrast audit (`Obsidian` + `Paper` themes) | **24 / 24 PASS** |
| Playwright 3-viewport QA (`1440×900`, `834×1024`, `390×844`) | **0 console errors, 0 failed requests, 0 overflow** |
| **Security Overall** | **6 / 6 PASS (`failures: []`)** |

## 2. Real Local Vault Benchmarks

- **Dataset**: Real Antigravity data on host (`~/.gemini/antigravity` + `~/.gemini/antigravity-cli`):
  - `11` top-level user conversations (exact 11/11 match with `agy acp` `session/list`)
  - `51` `transcript.jsonl` files on disk totaling **`13,814,166` bytes (`13.17 MB`)** and **`7,515` JSONL lines**

| Benchmark | Runs | P50 | P95 | Min | Max | Errors | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SQLite summary scan (`scan_all_sessions`) | 11 | **7.35 ms** | 48.33 ms | 3.58 ms | 48.33 ms | 0 | Read-only SQLite under live Antigravity App load |
| Full 51-file JSONL transcript parse (`13.17 MB`) | 7 | **84.93 ms** | 100.30 ms | 80.88 ms | 100.30 ms | 0 | **155.12 MB/s** throughput, **100.0%** parse success (`7,515 / 7,515` lines) |

**Limiter analysis**: Transcript parsing is CPU-bound on single-threaded `serde_json` deserialization (~155–218 MB/s depending on concurrent host load). For single-session interactive loads (~100 KB–600 KB), end-to-end parse time is `0.5–3.8 ms`, well below human perception.

## 3. Live WebSocket Relay & Ring-Buffer Replay Benchmark

- **Workload**: Real `axum` server bound to `127.0.0.1:0` + real `tokio-tungstenite` client sending `500` sequential `Ping` -> `Pong` JSON frames over TCP loopback, plus `EventBus` reconnect replay test (`after_seq`).

| Metric | Measured Value |
| --- | --- |
| Messages sent / received | `500` / `500` (`0` dropped) |
| Total E2E wall time | `62.23 ms` |
| Sustained round-trip throughput | **`8,034.72 msgs/sec`** |
| Per-message RTT P50 / P95 | **`115.1 µs`** / **`169.8 µs`** |
| Ring-buffer `after_seq` replay integrity | **PASS** (9/9 missed events replayed in strict order) |

**Limiter analysis**: Bound by Windows loopback TCP socket syscalls (`~115 µs` RTT), leaving >99% headroom for token-streaming workloads (~30–120 tokens/sec per active agent).

## 4. Live `agy acp` Multiplexed Engine Benchmark

- **Single run** (live external CLI process):
  - Cold spawn + `initialize` + `session/list` (`11` sessions): **`1,868.51 ms`** (`0` errors)
  - Warm multiplexed `session/resume` (`f14d28e4-0688-461a-be5c-aa30fb01aed6`): **`37.84 ms`** (`0` errors)

**Key takeaway**: Keeping one persistent multiplexed `agy acp` engine cuts session switch latency from `~1.87 s` (cold spawn) down to **`37.84 ms`** (~49× faster).
