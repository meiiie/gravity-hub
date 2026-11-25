---
paths:
  - "crates/**/*.rs"
  - "Cargo.toml"
---

# Rust Core Engineering Rules

- `#![forbid(unsafe_code)]` is enforced workspace-wide; never introduce `unsafe`.
- Keep each state domain owned by exactly one crate/actor:
  - `gravity-protocol`: wire & domain structs only, zero I/O.
  - `gravity-vault`: read-only `~/.gemini` SQLite/JSONL reading and OS file watching.
  - `gravity-adapter`: subprocess & JSON-RPC transport only.
  - `gravity-core`: runtime coordination, ring buffer, state DB, approval broker.
  - `gravity-server`: HTTP/WS transport, auth middleware, static asset embedding.
- Prefer bounded channels (`tokio::sync::mpsc::channel`, bounded `VecDeque` ring buffers) to guarantee bounded memory under streaming load.
- Never `.unwrap()` or `.expect()` on untrusted network, JSONL, or subprocess input in non-test code; return typed `thiserror` errors or log structured diagnostics.
- Verify every change with `cargo fmt --all -- --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace`.
