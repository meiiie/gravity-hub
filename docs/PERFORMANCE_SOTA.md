# GravityHub SOTA 2026 Performance Architecture & Optimization Plan

This document captures the systems-performance principles applied across GravityHub (Rust control plane + SQLite WAL + Axum WebSocket + React 19 PWA) to keep interactive latency sub-millisecond on local hosts and sustain smooth 60 fps rendering when scaling to 1,000+ conversations, multi-megabyte transcripts, and dozens of concurrent mobile/desktop clients.

## 1. Guiding Systems Principles (2026 SOTA)

1. **Mechanical Sympathy & Zero-Copy Fan-Out** (Brendan Gregg USE/RED, LMAX Disruptor, Tokio/Axum production patterns):
   - Serialize each WebSocket event **once** at publish time into an immutable `Arc<str>` wire envelope (`PublishedEvent`) rather than re-running `serde_json::to_string` per connected subscriber.
   - Broadcast only an 8-byte pointer clone across `tokio::sync::broadcast`, paired with `O(log N)` binary-search replay (`partition_point`) over per-session bounded ring buffers (`after_seq`).
   - Explicitly disable Nagle's algorithm (`TCP_NODELAY = true`) on accepted HTTP/WS sockets so small streamed token frames never stall for OS delayed-ACK windows (~40 ms on Windows/Linux).
2. **SQLite WAL Engineering** (SQLite 3.49+–3.51+ best practices):
   - Local single-host state belongs in embedded **SQLite WAL** (not an external PostgreSQL daemon).
   - Tune `PRAGMA journal_mode = WAL`, `PRAGMA synchronous = NORMAL`, `PRAGMA cache_size = -16000` (16 MiB), `PRAGMA mmap_size = 268435456` (256 MiB direct virtual-memory reads), `PRAGMA temp_store = MEMORY`, `PRAGMA busy_timeout = 5000`, `BEGIN IMMEDIATE` write transactions to eliminate deferred-lock `SQLITE_BUSY` upgrades, and `PRAGMA optimize` on graceful drain.
   - Open Antigravity's own `conversation_summaries.db` strictly read-only (`SQLITE_OPEN_READ_ONLY | SQLITE_OPEN_NO_MUTEX`, `PRAGMA query_only = ON`, `mmap_size = 256 MiB`).
3. **SIMD Byte Scanning & Zero-Copy Incremental Tailing**:
   - Scan JSONL newline boundaries using `memchr::memchr_iter` (AVX2/SSE2 vectorized byte search, safe Rust API under `#![forbid(unsafe_code)]`).
   - Deserialize hot metadata fields (`source`, `type`, `created_at`, `model`) via borrowed `Cow<'a, str>` from raw slices (`serde_json::from_slice`) to eliminate per-line heap allocations on the 95%+ unescaped lines.
   - Cache parsed transcript `Vec<TimelineItem>` + byte offset per session in `HubRuntime`: reopening a multi-megabyte conversation checks `file_len` and parses **only appended delta bytes** (`O(1)` when unchanged).
   - Coalesce filesystem `SummariesChanged` bursts (75 ms trailing window) so rapid agent tool loops never trigger redundant SQLite rescans or WebSocket broadcast storms.
4. **React 19 Streaming Canvas Engineering**:
   - **rAF Token Coalescing**: buffer high-frequency WebSocket `assistant_delta` chunks in mutable refs and flush at most once per animation frame (`requestAnimationFrame`, <= 60 Hz), preventing 50–100 React reconciliations/sec during fast LLM streaming.
   - **CSS Layout Containment**: apply `content-visibility: auto; contain-intrinsic-size: auto 180px;` to finalized conversation turns so off-screen history consumes near-zero layout/paint cost even across 1,000+ turn threads.
   - **Streaming-Safe Markdown**: self-heal unclosed fenced code blocks mid-stream to prevent syntax flicker and layout jumps.

## 2. Target Latency Budgets (Measured via `gravity-harness --release`)

| Path | Target Budget | Scaling Mechanism |
| --- | --- | --- |
| Warm session reopen (cached 1–10 MB transcript) | `< 1 ms` | Per-session incremental byte-offset cache |
| Full cold parse of 13+ MB real local JSONL | `< 65 ms` (`> 200 MB/s`) | `memchr` SIMD scan + `Cow<'a, str>` zero-copy serde |
| 25-subscriber WS fan-out (25,000 deliveries) | `< 150 µs` P50, `0` dropped | Pre-serialized `Arc<str>` zero-copy broadcast + `TCP_NODELAY` |
| SQLite WAL summary scan | `< 5 ms` P50 | `mmap_size` + `temp_store=MEMORY` + 75 ms watcher coalescing |
| Warm ACP session switch (`session/resume`) | `< 75 ms` | Single multiplexed persistent `agy acp` process |
| Idle + active RSS memory footprint | `< 40 MB` | Bounded ring buffers, zero GC, single native Rust binary |


---

## v6 Additions (Scroll Frame-Time Elimination, Zero-Hidden-DOM & Pre-Extractor Auth)

### 1. Eliminating 96 ms Scroll Spikes with `LazyAccordion` (Zero Hidden DOM)
- **Measured Bottleneck**: Profiling real Chromium `requestAnimationFrame` deltas while scrolling through a 2,491-item real conversation (`42207aaa`) revealed `P95 = 96.5 ms`, `max = 121.8 ms`, and `10` long frames (`> 50 ms`) caused by eagerly mounting collapsed `<UnifiedDiffView>`, `<pre>` tool outputs, and eager `JSON.stringify` inside CSS-grid `0fr` accordions.
- **SOTA Fix**: Replaced eager accordions in `web/src/components/TurnTimeline.tsx` with `LazyAccordion` (never computes or mounts collapsed children; mounts on frame 0, animates smoothly on frame 1, unmounts 240 ms after closing).
- **Measured Result**: On the exact same 2,491-item conversation, `domNodes = 3,817`, **`P50 = 16.7 ms`**, **`P95 = 20.3 ms` (4.75× faster)**, **`max = 22.9 ms` (5.32× lower peak)**, and **`0` long frames (`> 50 ms`)**.

### 2. Zero-Bloat Exact Diff Enrichment (`transcript_full.jsonl` Byte-Prefix Scan)
- Compact `transcript.jsonl` truncates large `write_file` payloads (`truncated_fields: ["tool_calls"]`). Instead of shipping multi-megabyte full transcripts to mobile clients, `crates/gravity-vault/src/transcript.rs` scans sibling `transcript_full.jsonl` via `memchr` + zero-deserialization raw byte `"step_index":<N>` prefix filtering, deserializing ONLY truncated step lines to attach compact 12-byte `DiffStats { added, removed, is_new_file }` while maintaining **`164.37 MB/s`** aggregate vault throughput.

### 3. SOTA Smart 120fps Auto-Scroll (`useSmartAutoScroll`) & Code Splitting
- `web/src/hooks/useSmartAutoScroll.ts` replaces smooth-scroll animation queues during rapid LLM streaming with rAF-synced synchronous `scrollTop = scrollHeight` snapping while pinned, plus immediate wheel/scroll upward intent detection so streaming never fights the user.
- Vite `manualChunks` + `React.lazy` split `markdown-vendor`, `react-vendor`, `icons-vendor`, `SettingsModal`, `CustomizationsView`, and `MobilePairModal`, reducing the main entry JS chunk from `546.65 kB` down to **`111.52 kB` (`29.31 kB` gzip)**.

### 4. Pre-Extractor Axum Auth Middleware
- All protected `/api/*` endpoints are wrapped in `axum::middleware::from_fn_with_state(auth_middleware)` so unauthenticated requests fail closed with `401 Unauthorized` before any JSON/query extractor can emit `422 Unprocessable Entity`.
