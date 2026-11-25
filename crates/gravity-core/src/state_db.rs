use std::path::Path;
use std::time::Duration;

use rusqlite::{Connection, TransactionBehavior, params};

/// Durable `SQLite` WAL store owned exclusively by `GravityHub` for pinned projects
/// and session annotations (separate from Antigravity's read-only DB).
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
             );",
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

    pub fn optimize(&self) {
        let _ = self.conn.execute_batch("PRAGMA optimize;");
    }
}
