# gravity-protocol — Ownership & Invariants

- **Single owner** of all shared wire types (`HubEvent`, `ClientWsMessage`, `SessionSummary`, `TimelineItem`, `ApprovalRequest`, `ConfigOption`) and workspace path normalization.
- **Invariant**: Zero filesystem, network, or subprocess I/O in this crate. Must remain fast to compile and trivially testable.
- **Verify**: `cargo test -p gravity-protocol && cargo clippy -p gravity-protocol --all-targets -- -D warnings`
