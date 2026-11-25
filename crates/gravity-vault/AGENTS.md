# gravity-vault — Ownership & Invariants

- **Single owner** of reading local Antigravity metadata (`conversation_summaries.db`), parsing JSONL transcripts (`brain/<id>/.system_generated/logs/transcript.jsonl`), and OS-native filesystem watching (`notify`).
- **Hard invariant**: Strictly **read-only** on `~/.gemini/antigravity*`. Always open SQLite with `SQLITE_OPEN_READ_ONLY | SQLITE_OPEN_NO_MUTEX` and never mutate Antigravity's own files.
- **Performance invariant**: `parse_transcript_from_offset` reads only appended bytes so live watching of active App sessions is O(delta) rather than O(file_size).
- **Verify**: `cargo test -p gravity-vault && cargo clippy -p gravity-vault --all-targets -- -D warnings`
