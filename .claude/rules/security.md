---
paths:
  - "crates/gravity-server/**"
  - "crates/gravity-adapter/**"
  - "web/**"
---

# Security & Boundary Rules

- Use documented, sanctioned Antigravity interfaces only (`agy acp`, explicitly configured `ConversationService`, read-only `~/.gemini` transcripts/summaries). Never probe undocumented host ports or scrape external process memory/command lines.
- All API/WebSocket routes (except `/healthz`, `/api/auth/pair`, and static shell files) must enforce constant-time token or HttpOnly session-cookie authentication (`subtle::ConstantTimeEq`).
- Default bind address is `127.0.0.1`; binding non-loopback requires explicit `--bind` flag and enforces auth.
- Never log tokens, cookies, or credential file contents.
