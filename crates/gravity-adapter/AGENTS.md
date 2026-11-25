# gravity-adapter — Ownership & Invariants

- **Single owner** of agent subprocesses and wire protocols (`AgentAdapter` trait + `AntigravityAcpAdapter`).
- **Lessons encoded from `scratch/` prototypes**:
  - `agy acp` 1.5.17 `session/list` returns both Antigravity App and CLI sessions with real titles and URL-encoded workspace paths (`/e%3A/...`).
  - `session/resume` attaches natively to Antigravity App session IDs without history replay; history is served instantaneously by `gravity-vault`. Never fall back to `session/load` for App sessions (it returns `-32002 Session not found`).
  - Always set `AGY_CLI_DISABLE_AUTO_UPDATE=true` on the spawned `agy acp` process so background updates never kill an active multiplexed RPC pipe on Windows.
  - Handle bidirectional server requests (`session/request_permission` and `elicitation/create`) and never auto-approve `interaction_*` question requests.
- **Verify**: `cargo test -p gravity-adapter && cargo clippy -p gravity-adapter --all-targets -- -D warnings`
