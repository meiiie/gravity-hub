# web — Frontend PWA Ownership & Invariants

- **Single owner** of the responsive Mobile-First & Desktop PWA UI embedded into `gravity-server` via `rust-embed` (`web/dist/`).
- **Auth invariant**: Automatically extracts `#token=<hex>` from the pairing hash, calls `POST /api/auth/pair` to exchange for an HttpOnly `SameSite=Strict` cookie, and immediately clears the hash from `window.history` so secrets never linger in browser history.
- **Reconnect invariant**: Tracks `lastSeq` per active conversation and sends `Subscribe { sessionId, afterSeq }` on every WebSocket reconnect.
- **Verify**: `pnpm -C web typecheck && pnpm -C web build`
