# GravityHub Benchmarks & Compliance Report

All metrics below were collected on `--release` builds (`opt-level = 3`, thin LTO, stripped symbols) using `cargo run --release -p gravity-harness -- --all` and saved to `harness/results/latest-benchmark.json`.

## Environment & Hardware

- **Timestamp**: `2026-11-25T16:43:30Z`
- **OS / Arch**: Windows `x86_64`
- **CPU**: 8 logical cores
- **Rust toolchain**: `1.97.1-x86_64-pc-windows-msvc`
- **Antigravity CLI**: `agy 1.5.17`
- **Release binary size**: `6.68 MB` (`target/release/gravity-hub.exe`, includes bundled React PWA)
- **Measured process RSS (full harness + Tokio + SQLite + Reqwest + WS)**: `31.44 MB`

## 1. Security & Compliance Audit

| Check | Result |
| --- | --- |
| Unauthenticated `GET /api/projects` rejected with `401` | PASS |
| Invalid Bearer token rejected with `401` | PASS |
| Unauthenticated `WS /ws` upgrade rejected | PASS |
| Pairing `POST /api/auth/pair` sets `HttpOnly; SameSite=Strict` cookie | PASS |
| Path traversal session ID (`../secret`) rejected (`400`/`404`) | PASS |
| Zero `unsafe` blocks/functions in `crates/` (`#![forbid(unsafe_code)]`) | PASS |
| **Overall** | **6 / 6 PASS (`failures: []`)** |

## 2. Real Local Vault Benchmarks

- **Dataset**: Real Antigravity data on host (`~/.gemini/antigravity` + `~/.gemini/antigravity-cli`):
  - `11` top-level user conversations (filtering `38` internal child subagent rows from `conversation_summaries.db` — exact 11/11 match with `agy acp` `session/list`)
  - `50` `transcript.jsonl` files on disk totaling **`12,919,773` bytes (`12.32 MB`)** and **`7,033` JSONL lines**

| Benchmark | Runs | P50 | P95 | Min | Max | Errors | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SQLite summary scan (`scan_all_sessions`) | 11 | **2.27 ms** | 10.52 ms | 2.06 ms | 10.52 ms | 0 | First run cold OS page cache (`10.52 ms`), steady-state ~`2.2 ms` |
| Full 50-file JSONL transcript parse (`12.32 MB`) | 7 | **56.56 ms** | 137.47 ms | 53.04 ms | 137.47 ms | 0 | **217.84 MB/s** throughput, **100.0%** parse success (`7,033 / 7,033` lines) |

**Limiter analysis**: Transcript parsing is CPU-bound on single-threaded `serde_json` deserialization after cold page-cache warmup (~218 MB/s on 1 core). For single-session interactive loads (~100 KB–600 KB), end-to-end parse time is `0.5–2.8 ms`, well below human perception.

## 3. Live WebSocket Relay & Ring-Buffer Replay Benchmark

- **Workload**: Real `axum` server bound to `127.0.0.1:0` + real `tokio-tungstenite` client sending `500` sequential `Ping` -> `Pong` JSON frames over TCP loopback, plus `EventBus` reconnect replay test (`after_seq`).

| Metric | Measured Value |
| --- | --- |
| Messages sent / received | `500` / `500` (`0` dropped) |
| Total E2E wall time | `47.35 ms` |
| Sustained round-trip throughput | **`10,560.29 msgs/sec`** |
| Per-message RTT P50 / P95 | **`91.3 µs`** / **`118.6 µs`** |
| Ring-buffer `after_seq` replay integrity | **PASS** (9/9 missed events replayed in strict order) |

**Limiter analysis**: Bound by Windows loopback TCP socket syscalls (`~91 µs` RTT), leaving >99% headroom for token-streaming workloads (~30–120 tokens/sec per active agent).

## 4. Live `agy acp` Multiplexed Engine Benchmark

- **Single run** (live external CLI process):
  - Cold spawn + `initialize` + `session/list` (`11` sessions): **`2,393.16 ms`** (`0` errors)
  - Warm multiplexed `session/resume` (`f14d28e4-0688-461a-be5c-aa30fb01aed6`): **`69.34 ms`** (`0` errors)

**Key takeaway**: Keeping one persistent multiplexed `agy acp` engine cuts session switch latency from `~2.4 s` (cold spawn) down to **`69.34 ms`** (~34× faster).
