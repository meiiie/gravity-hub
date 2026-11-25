# GravityHub Architecture

## Design Goals

1. **Native Antigravity parity**: Instant sidebar grouped by real project folder, full conversation history (user prompts, collapsible thinking traces, tool calls/outputs, token usage), live streaming turns, interactive permission/question approval cards, and live Model / Thinking Level / Mode selectors.
2. **Systems-grade efficiency**: Single Rust binary (`6.68 MB`), zero garbage-collection pauses, OS-native filesystem watching (`ReadDirectoryChangesW` / `inotify` / `FSEvents`), and a single multiplexed `agy acp` subprocess instead of spawning one process per session.
3. **Strict single-owner boundaries**: Every piece of state has exactly one owning crate so scaling to Codex (`codex app-server`) and Claude Code (`stream-json` / SDK) requires adding only a new `AgentAdapter` implementation.

## Subsystem Ownership

| Crate / Folder | Owned State | Key Responsibilities |
| --- | --- | --- |
| `crates/gravity-protocol` | None (pure types) | Wire structs (`SessionSummary`, `TimelineItem`, `HubEvent`, `ClientWsMessage`) and `normalize_workspace_path` merging `/e%3A/...`, `file:///e%3A/...`, and `E:\...`. |
| `crates/gravity-vault` | Read-only `~/.gemini` handles | SQLite read-only summary scanning (`conversation_summaries.db`), incremental byte-offset JSONL tailing (`transcript.jsonl`), and OS-native `notify` watching. |
| `crates/gravity-adapter` | Child agent subprocesses | `AgentAdapter` async trait + `AntigravityAcpAdapter`: multiplexed JSON-RPC 2.0 stdin/stdout pipe, server-initiated permission/question broker (`session/request_permission`), auto-restart on exit. |
| `crates/gravity-core` | `HubRuntime`, `EventBus`, `.gravity-hub/state.db` | Merges Vault + ACP session lists, maintains bounded 1,024-event per-session ring buffers with monotonic `seq`, manages pinned projects in SQLite WAL. |
| `crates/gravity-server` | TCP listener, auth token, static assets | Axum HTTP + WebSocket routes, `subtle::ConstantTimeEq` Bearer/Cookie auth, gzip compression, `rust-embed` serving `web/dist`. |
| `web/` | Browser UI state | Responsive dark-mode PWA (desktop persistent sidebar + mobile slide-over drawer), auto-reconnecting WS client with `after_seq` replay. |

## Key Engineering Decisions (Encoded from Prototypes)

1. **Multiplexed `agy acp` over per-session subprocesses**:
   - Prototyping `agy acp` 1.5.17 confirmed `session/list` returns both Antigravity App and CLI top-level sessions with real titles and workspace URIs, and `session/resume` attaches directly to Antigravity App session IDs in `~69 ms` (vs `~1.7 s` cold spawn).
   - `session/load` returns `-32002 Session not found` for App-originated sessions; therefore `gravity-core` pairs instant disk transcript loading from `gravity-vault` (`~2 ms` per session) with live `session/resume` via `gravity-adapter`.
2. **Incremental `O(delta)` transcript tailing**:
   - `parse_transcript_from_offset` seeks directly to the previous byte offset and only consumes newline-terminated records, preventing partial-JSON errors while Antigravity App actively writes to disk.
3. **Zero-drop mobile reconnection**:
   - Every `HubEvent` carries a global monotonic `seq: u64`. Reconnecting mobile browsers send `Subscribe { session_id, after_seq }`, receiving missed events from the session ring buffer before switching to the live broadcast stream.
4. **Sanctioned protocol invariant**:
   - No undocumented host port probing or external process memory/cmdline scraping. Every integration uses official `agy acp` JSON-RPC 2.0 and read-only local data files.

## Roadmap: Multi-Agent Expansion

Adding Codex and Claude Code requires **zero changes** to `gravity-core`, `gravity-server`, or `web/` UI beyond adding their `ProviderKind` badge:

- **Phase 2 (`CodexAdapter`)**: Implement `AgentAdapter` against `codex app-server` JSON-RPC + read-only vault scanner for `~/.codex/sessions`.
- **Phase 3 (`ClaudeAdapter`)**: Implement `AgentAdapter` against `claude --output-format stream-json` / Agent SDK + read-only vault scanner for `~/.claude/projects`.
- **Phase 4 (Web Push VAPID)**: Persist push subscriptions in `state.db` to wake locked iOS/Android PWAs on `ApprovalRequested` and `TurnFinished`.
