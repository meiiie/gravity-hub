# GravityHub Benchmarks & Compliance Report

All metrics below were collected on `--release` builds (`opt-level = 3`, thin LTO, stripped symbols) using `.\target\release\gravity-harness.exe --all` and saved to `harness/results/latest-benchmark.json`.

For the full SOTA 2026 performance engineering design behind v5 (SIMD `memchr` + zero-copy `Cow` parser, SQLite WAL & `mmap_size`, pre-serialized `Arc<str>` fan-out, `TCP_NODELAY`, O(1) incremental transcript cache, 75 ms watcher coalescing, and React 19 `requestAnimationFrame` token batching), see [PERFORMANCE_SOTA.md](PERFORMANCE_SOTA.md).

## Environment & Hardware

- **Timestamp**: `2026-11-25T18:28:30Z`
- **OS / Arch**: Windows `x86_64`
- **CPU**: 8 logical cores
- **Rust toolchain**: `1.97.1-x86_64-pc-windows-msvc`
- **Antigravity CLI**: `agy 1.5.17`
- **Release single-binary size**: `8.01 MB` (`8,394,240` bytes, `target/release/gravity-hub.exe`, includes bundled React 19 PWA + offline `Inter` (134/134 Vietnamese glyphs) & `JetBrains Mono` fonts + 14-language `highlight.js` + client-side QR encoder)
- **Live running server idle RSS (`gravity-hub.exe`)**: **`15.80 MB`**
- **Full benchmark harness peak RSS** (after scanning 56 real transcripts + 10,000-line JSONL stress test + 25 fan-out subscribers + WS + HTTP client): **`34.34 MB`**

## 1. Before (v4) vs After (v5 SOTA) Measured Speedups

| Optimization Target | v4 Baseline | v5 SOTA | Measured Delta |
| --- | --- | --- | --- |
| SQLite summary scan P50 (`scan_all_sessions`) | `7.35 ms` | **`3.37 ms`** | **2.18× faster** |
| SQLite summary scan P95 (tail under live App load) | `48.33 ms` | **`4.96 ms`** | **9.74× faster** |
| Real vault JSONL parser throughput | `155.12 MB/s` | **`176.72 MB/s`** | **+13.9% faster** |
| Session detail cold vs warm O(1) cache (`2,135` items) | `15.22 ms` (cold) | **`2.90 ms`** (warm P50) | **5.25× faster** |
| WebSocket loopback RTT P50 (`TCP_NODELAY` + pre-serialized) | `115.1 µs` | **`85.1 µs`** | **-26.1% latency** |
| WebSocket loopback RTT P95 | `169.8 µs` | **`124.0 µs`** | **-27.0% latency** |
| WebSocket sustained round-trip throughput | `8,034.72 msgs/s` | **`10,985.32 msgs/s`** | **+36.7% throughput** |
| Multi-client EventBus fan-out (`25 × 1,000` deliveries) | per-client JSON | **`3.57 ms` (`6.997M deliv/s`)** | **0 dropped, 1× serialize** |

## 2. Security, Contrast & Multi-Viewport Quality Gates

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

## 3. Real Local Vault & High-Scale Stress Benchmarks

- **Real Local Dataset**: Antigravity live data on host (`~/.gemini/antigravity` + `~/.gemini/antigravity-cli`):
  - `11` top-level user conversations (exact 11/11 match with `agy acp` `session/list`)
  - `56` `transcript.jsonl` files totaling **`15,819,611` bytes (`15.09 MB`)** and **`8,498` JSONL lines**

| Benchmark | Runs | P50 | P95 | Min | Max | Errors | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SQLite summary scan (`scan_all_sessions`) | 11 | **3.37 ms** | **4.96 ms** | 2.40 ms | 4.96 ms | 0 | Read-only SQLite (`mmap_size`, `cache_size`, `temp_store=MEMORY`) |
| Full 56-file JSONL parse (`15.09 MB`) | 7 | **85.37 ms** | 148.78 ms | 76.95 ms | 148.78 ms | 0 | **176.72 MB/s**, **100.0%** parse success (`8,498 / 8,498` lines) |
| Real session O(1) incremental cache (`2,135` items) | 5 warm | **2.90 ms** | — | — | — | 0 | Cold `15.22 ms` -> Warm `2.90 ms` (**5.25× speedup**) |
| Synthetic scale stress (`10,000` JSONL lines, `3.64 MB`) | 1 | **39.91 ms** | — | — | — | 0 | **91.10 MB/s**, `0` parse errors |

## 4. Zero-Copy EventBus Fan-Out & Live WebSocket Relay

- **Fan-out stress (`fanoutBench`)**: `25` simultaneous subscribers receiving `1,000` events (`25,000` total deliveries) with single-serialization `PublishedEvent { seq, session_id, json: Arc<str> }`:
  - Total wall time: **`3.57 ms`**
  - Sustained delivery rate: **`6,996,725.53 deliveries/sec`** (`0` dropped)
- **Live WebSocket loopback (`wsRelayBench`)**: real `axum` server with `TCP_NODELAY` on `127.0.0.1:0` + `tokio-tungstenite` client (`500` sequential `Ping` -> `Pong` RTT frames + `O(log N)` binary-search `after_seq` replay check):
  - Messages sent / received: `500 / 500` (`0` dropped)
  - Total E2E wall time: **`45.52 ms`**
  - Sustained round-trip throughput: **`10,985.32 msgs/sec`**
  - Per-message RTT P50 / P95: **`85.1 µs`** / **`124.0 µs`**
  - Ring-buffer `after_seq` replay integrity: **PASS** (9/9 missed events replayed in strict order)

## 5. Live `agy acp` Multiplexed Engine Benchmark

- Cold spawn + `initialize` + `session/list` (`11` sessions): **`2,141.65 ms`** (`0` errors)
- Warm multiplexed `session/resume` (`f14d28e4-0688-461a-be5c-aa30fb01aed6`): **`44.49 ms`** (`0` errors, **~48× faster** than cold spawn)
