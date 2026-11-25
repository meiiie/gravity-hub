# gravity-core — Ownership & Invariants

- **Single owner** of `HubRuntime`: merged project/session catalog, per-session bounded ring buffer (`EventBus`), approval queue, and durable hub metadata SQLite WAL database.
- **Invariant**: Every `HubEvent` gets a strictly monotonic `seq: u64`. Reconnecting clients replay `seq > after_seq` from the ring buffer before consuming live broadcasts so flaky mobile connections drop zero streamed tokens.
- **Verify**: `cargo test -p gravity-core && cargo clippy -p gravity-core --all-targets -- -D warnings`
