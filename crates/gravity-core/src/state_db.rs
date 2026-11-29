use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use chrono::Utc;
use gravity_protocol::{HubSettings, SavedPrompt};
use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};

static PROMPT_ID_SEQ: AtomicU64 = AtomicU64::new(1);

fn next_prompt_id() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0);
    let seq = PROMPT_ID_SEQ.fetch_add(1, Ordering::Relaxed);
    format!("pr_{nanos:x}_{seq:x}")
}

pub fn derive_prompt_title(content: &str) -> String {
    let first_line = content
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or("");
    let compact: String = first_line.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut chars = compact.chars();
    let taken: String = chars.by_ref().take(64).collect();
    if chars.next().is_some() {
        format!("{}…", taken.trim_end())
    } else if taken.is_empty() {
        "Prompt".to_string()
    } else {
        taken
    }
}

/// Durable `SQLite` WAL store owned exclusively by `GravityHub` for pinned projects
/// and hub preferences (separate from Antigravity's read-only DB).
/// Tuned per 2026 SOTA `SQLite` WAL settings (`mmap_size`, `cache_size`, `temp_store=MEMORY`,
/// `BEGIN IMMEDIATE` write transactions, and `PRAGMA optimize`).
pub struct StateDb {
    conn: Connection,
}

impl StateDb {
    pub fn open(path: &Path) -> Result<Self, rusqlite::Error> {
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let conn = Connection::open(path)?;
        conn.busy_timeout(Duration::from_secs(5))?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA cache_size = -16000;
             PRAGMA mmap_size = 268435456;
             PRAGMA temp_store = MEMORY;
             PRAGMA foreign_keys = ON;
             CREATE TABLE IF NOT EXISTS pinned_projects (
                project_key TEXT PRIMARY KEY,
                display_path TEXT NOT NULL,
                name TEXT NOT NULL,
                created_at TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS hub_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS saved_prompts (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                pinned INTEGER NOT NULL DEFAULT 0,
                use_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_saved_prompts_order
                ON saved_prompts (pinned DESC, updated_at DESC);",
        )?;
        Ok(Self { conn })
    }

    pub fn pin_project(
        &mut self,
        project_key: &str,
        display_path: &str,
        name: &str,
    ) -> Result<(), rusqlite::Error> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute(
            "INSERT OR REPLACE INTO pinned_projects (project_key, display_path, name, created_at) \
             VALUES (?1, ?2, ?3, datetime('now'))",
            params![project_key, display_path, name],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn unpin_project(&mut self, project_key: &str) -> Result<(), rusqlite::Error> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute(
            "DELETE FROM pinned_projects WHERE project_key = ?1",
            params![project_key],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn list_pinned_projects(&self) -> Result<Vec<(String, String, String)>, rusqlite::Error> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT project_key, display_path, name FROM pinned_projects ORDER BY name",
        )?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        let mut out = Vec::new();
        for row in rows.flatten() {
            out.push(row);
        }
        Ok(out)
    }

    pub fn get_settings(&self) -> HubSettings {
        let Ok(mut stmt) = self
            .conn
            .prepare_cached("SELECT value FROM hub_settings WHERE key = 'hub_settings_v1'")
        else {
            return HubSettings::default();
        };
        let raw: Option<String> = stmt.query_row([], |r| r.get(0)).ok();
        raw.and_then(|s| serde_json::from_str::<HubSettings>(&s).ok())
            .unwrap_or_default()
    }

    pub fn save_settings(&mut self, settings: &HubSettings) -> Result<(), rusqlite::Error> {
        let serialized = serde_json::to_string(settings).unwrap_or_else(|_| "{}".to_string());
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute(
            "INSERT OR REPLACE INTO hub_settings (key, value, updated_at) \
             VALUES ('hub_settings_v1', ?1, datetime('now'))",
            params![serialized],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn optimize(&self) {
        let _ = self.conn.execute_batch("PRAGMA optimize;");
    }

    pub fn list_saved_prompts(&self) -> Result<Vec<SavedPrompt>, rusqlite::Error> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, title, content, pinned, use_count, created_at, updated_at \
             FROM saved_prompts \
             ORDER BY pinned DESC, updated_at DESC, created_at DESC",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(SavedPrompt {
                id: r.get(0)?,
                title: r.get(1)?,
                content: r.get(2)?,
                pinned: r.get::<_, i64>(3)? != 0,
                use_count: r.get::<_, i64>(4)?.max(0) as u64,
                created_at: r.get(5)?,
                updated_at: r.get(6)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows.flatten() {
            out.push(row);
        }
        Ok(out)
    }

    pub fn get_saved_prompt(&self, id: &str) -> Result<Option<SavedPrompt>, rusqlite::Error> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, title, content, pinned, use_count, created_at, updated_at \
             FROM saved_prompts WHERE id = ?1",
        )?;
        stmt.query_row(params![id], |r| {
            Ok(SavedPrompt {
                id: r.get(0)?,
                title: r.get(1)?,
                content: r.get(2)?,
                pinned: r.get::<_, i64>(3)? != 0,
                use_count: r.get::<_, i64>(4)?.max(0) as u64,
                created_at: r.get(5)?,
                updated_at: r.get(6)?,
            })
        })
        .optional()
    }

    pub fn create_saved_prompt(
        &mut self,
        title: Option<&str>,
        content: &str,
        pinned: bool,
    ) -> Result<SavedPrompt, rusqlite::Error> {
        let trimmed = content.trim();
        let now = Utc::now().to_rfc3339();
        let explicit_title = title.map(str::trim).filter(|s| !s.is_empty());

        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;

        // Smart idempotency: if identical prompt text is already saved, refresh it instead of duplicating.
        let existing_id: Option<String> = tx
            .query_row(
                "SELECT id FROM saved_prompts WHERE content = ?1 LIMIT 1",
                params![trimmed],
                |r| r.get(0),
            )
            .optional()?;

        let target_id = if let Some(id) = existing_id {
            if let Some(new_title) = explicit_title {
                tx.execute(
                    "UPDATE saved_prompts SET title = ?1, pinned = CASE WHEN ?2 != 0 THEN 1 ELSE pinned END, updated_at = ?3 WHERE id = ?4",
                    params![new_title, i64::from(pinned), &now, &id],
                )?;
            } else {
                tx.execute(
                    "UPDATE saved_prompts SET pinned = CASE WHEN ?1 != 0 THEN 1 ELSE pinned END, updated_at = ?2 WHERE id = ?3",
                    params![i64::from(pinned), &now, &id],
                )?;
            }
            id
        } else {
            let id = next_prompt_id();
            let resolved_title = explicit_title
                .map(ToOwned::to_owned)
                .unwrap_or_else(|| derive_prompt_title(trimmed));
            tx.execute(
                "INSERT INTO saved_prompts (id, title, content, pinned, use_count, created_at, updated_at) \
                 VALUES (?1, ?2, ?3, ?4, 0, ?5, ?5)",
                params![id, resolved_title, trimmed, i64::from(pinned), &now],
            )?;
            id
        };

        tx.commit()?;
        self.get_saved_prompt(&target_id)?
            .ok_or(rusqlite::Error::QueryReturnedNoRows)
    }

    pub fn update_saved_prompt(
        &mut self,
        id: &str,
        title: Option<&str>,
        content: Option<&str>,
        pinned: Option<bool>,
    ) -> Result<Option<SavedPrompt>, rusqlite::Error> {
        let Some(existing) = self.get_saved_prompt(id)? else {
            return Ok(None);
        };
        let next_content = content
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(&existing.content)
            .to_string();
        let next_title = match title.map(str::trim) {
            Some(t) if !t.is_empty() => t.to_string(),
            Some(_) => derive_prompt_title(&next_content),
            None => existing.title,
        };
        let next_pinned = pinned.unwrap_or(existing.pinned);
        let now = Utc::now().to_rfc3339();

        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute(
            "UPDATE saved_prompts SET title = ?1, content = ?2, pinned = ?3, updated_at = ?4 WHERE id = ?5",
            params![next_title, next_content, i64::from(next_pinned), now, id],
        )?;
        tx.commit()?;
        self.get_saved_prompt(id)
    }

    pub fn increment_prompt_use(
        &mut self,
        id: &str,
    ) -> Result<Option<SavedPrompt>, rusqlite::Error> {
        let now = Utc::now().to_rfc3339();
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let changed = tx.execute(
            "UPDATE saved_prompts SET use_count = use_count + 1, updated_at = ?1 WHERE id = ?2",
            params![now, id],
        )?;
        tx.commit()?;
        if changed == 0 {
            return Ok(None);
        }
        self.get_saved_prompt(id)
    }

    pub fn delete_saved_prompt(&mut self, id: &str) -> Result<bool, rusqlite::Error> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let changed = tx.execute("DELETE FROM saved_prompts WHERE id = ?1", params![id])?;
        tx.commit()?;
        Ok(changed > 0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saved_prompts_crud_dedup_pin_order_and_persistence() {
        let dir = tempfile::tempdir().expect("tempdir");
        let db_path = dir.path().join("state.db");

        {
            let mut db = StateDb::open(&db_path).expect("open db");
            let first = db
                .create_saved_prompt(
                    None,
                    "Review this PR for race conditions\nCheck locks.",
                    false,
                )
                .expect("create first");
            assert_eq!(first.title, "Review this PR for race conditions");
            assert!(!first.pinned);
            assert_eq!(first.use_count, 0);

            // Re-saving identical content deduplicates cleanly instead of inserting a copy.
            let dup = db
                .create_saved_prompt(
                    Some("PR Race Audit"),
                    "Review this PR for race conditions\nCheck locks.",
                    false,
                )
                .expect("dedupe");
            assert_eq!(dup.id, first.id);
            assert_eq!(dup.title, "PR Race Audit");

            let second = db
                .create_saved_prompt(Some("System Audit"), "Audit memory safety & latency", true)
                .expect("create pinned");
            assert!(second.pinned);

            let listed = db.list_saved_prompts().expect("list");
            assert_eq!(listed.len(), 2);
            assert_eq!(listed[0].id, second.id, "pinned prompt must sort first");

            let used = db
                .increment_prompt_use(&first.id)
                .expect("increment")
                .expect("found");
            assert_eq!(used.use_count, 1);

            let edited = db
                .update_saved_prompt(&first.id, Some("Updated Title"), None, Some(true))
                .expect("update")
                .expect("found");
            assert_eq!(edited.title, "Updated Title");
            assert!(edited.pinned);

            assert!(db.delete_saved_prompt(&second.id).expect("delete"));
            assert!(!db.delete_saved_prompt(&second.id).expect("delete missing"));
        }

        // Verify WAL persistence across clean reopen
        let reopened = StateDb::open(&db_path).expect("reopen");
        let remaining = reopened.list_saved_prompts().expect("list reopened");
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].title, "Updated Title");
        assert_eq!(remaining[0].use_count, 1);
    }
}
