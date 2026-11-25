# gravity-server — Ownership & Invariants

- **Single owner** of HTTP/WebSocket routes, constant-time authentication (`auth.rs`), static PWA asset embedding (`assets.rs`), and CLI binary (`gravity-hub`).
- **Hard invariants**:
  - Never expose `/api/*` or `/ws` without valid constant-time Bearer token or HttpOnly session cookie (only `/healthz`, `/api/auth/pair`, `/api/auth/status`, and static shell assets are public).
  - Never log tokens or cookie values.
  - Embedded `web/dist` is rebuilt via `pnpm -C web build` before `cargo build --release -p gravity-server`.
- **Verify**: `cargo test -p gravity-server && cargo clippy -p gravity-server --all-targets -- -D warnings`
