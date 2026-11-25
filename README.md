# GravityHub

High-performance **Rust** local control plane and installable **Web / Mobile PWA** for remotely driving Google Antigravity (App & CLI via native ACP) with sub-millisecond relay latency, minimal memory footprint, and an extensible `AgentAdapter` architecture ready for Codex and Claude Code.

- **Single native binary**: `6.68 MB` (`gravity-hub.exe` with embedded React 19 + Tailwind v4 PWA)
- **Zero `unsafe` Rust**: `#![forbid(unsafe_code)]` across all workspace crates
- **All Antigravity sessions, grouped by real project**: merges Antigravity App (`~/.gemini/antigravity`) and CLI (`~/.gemini/antigravity-cli`) sessions with native `agy acp` `session/list` and `session/resume`
- **Resilient mobile streaming**: monotonic sequenced `EventBus` with per-session ring-buffer replay (`after_seq`) so flaky 4G/Wi-Fi reconnects drop zero streamed tokens

## Architecture

```mermaid
flowchart LR
    Phone["Phone / Desktop PWA\n(React 19 + Tailwind v4)"] <-- "HTTPS + WSS\n(LAN / Tailscale / Cloudflare Tunnel)" --> Server["gravity-server\n(Axum + Constant-Time Auth + rust-embed)"]
    Server --> Core["gravity-core\n(HubRuntime + EventBus Ring Buffer + SQLite WAL)"]
    Core --> Vault["gravity-vault\n(Read-Only SQLite + 218 MB/s JSONL Parser + OS notify)"]
    Core --> Adapter["gravity-adapter\n(AgentAdapter Trait + Multiplexed agy acp JSON-RPC 2.0)"]
    Vault -. "read-only + live tail" .-> GeminiDir["~/.gemini/antigravity*\n(conversation_summaries.db + brain/*/transcript.jsonl)"]
    Adapter <--> Agy["agy acp\n(Official Antigravity ACP Server)"]
```

## Measured Performance (`--release`, Real Local Dataset)

Measured by `cargo run --release -p gravity-harness -- --all` on Windows x86_64 (8 CPU cores, `agy 1.5.17`, 50 real Antigravity transcript files totaling `12.32 MB` / `7,033` JSONL lines). Full methodology and ranges in [docs/BENCHMARKS.md](docs/BENCHMARKS.md).

| Metric | Measured Result | Runs | Errors |
| --- | --- | --- | --- |
| Release single-binary size (with embedded PWA) | **6.68 MB** | — | 0 |
| Vault SQLite cold summary scan (P50 / P95) | **2.27 ms** / **10.52 ms** | 11 | 0 |
| Full JSONL transcript parse (`12.32 MB`, 50 files, P50) | **56.56 ms** (**217.84 MB/s**) | 7 | 0 (100% parsed) |
| WebSocket live relay RTT (P50 / P95) | **91.3 µs** / **118.6 µs** (**10,560 msg/s**) | 500 | 0 dropped |
| Warm multiplexed ACP `session/resume` | **69.34 ms** | 1 | 0 |
| Security & compliance audit (Auth, WS, traversal, `unsafe`) | **6 / 6 PASS** | — | 0 |

## Quickstart

### Prerequisites
- Rust `1.97.1` (auto-selected via `rust-toolchain.toml`)
- Node.js 22+ & `pnpm` 12+ (for rebuilding `web/dist`)
- Google Antigravity CLI (`agy` 1.5.x+, authenticated)

### Build & Run

```bash
# 1. Build embedded PWA assets
pnpm -C web install --frozen-lockfile
pnpm -C web build

# 2. Build optimized single binary
cargo build --release -p gravity-server

# 3. Start GravityHub (prints a one-click pairing URL)
./target/release/gravity-hub serve --bind 127.0.0.1:7420
```

Open the printed `Pair URL` (`http://127.0.0.1:7420/#token=...`) in your browser. The PWA exchanges the token for an `HttpOnly; SameSite=Strict` cookie and immediately removes `#token=` from the address bar.

For remote access from your phone over Cloudflare Tunnel + Zero Trust or Tailscale, see [docs/RUNBOOK.md](docs/RUNBOOK.md).

## Repository Layout

```text
GravityHub/
├── AGENTS.md                   # Engineering contract & single-owner map
├── CLAUDE.md                   # Pointer to AGENTS.md
├── Cargo.toml                  # Rust workspace (edition 2024, forbid unsafe_code)
├── crates/
│   ├── gravity-protocol/       # Zero-IO canonical schema & Windows/POSIX URI normalization
│   ├── gravity-vault/          # Read-only Antigravity SQLite + JSONL parser + OS watcher
│   ├── gravity-adapter/        # AgentAdapter trait + multiplexed `agy acp` JSON-RPC client
│   ├── gravity-core/           # HubRuntime, EventBus ring buffer, SQLite WAL state DB
│   └── gravity-server/         # Axum HTTP/WS server, constant-time auth, embedded PWA binary
├── web/                        # React 19 + Vite + Tailwind v4 Mobile/Desktop PWA
├── harness/                    # Compliance audit & reproducible benchmark harness
└── docs/                       # ARCHITECTURE.md, BENCHMARKS.md, RUNBOOK.md
```

## Verification

```bash
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
pnpm -C web typecheck && pnpm -C web build
cargo run --release -p gravity-harness -- --all
```

## License

MIT — see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
