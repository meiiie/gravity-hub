use std::path::Path;

use rusqlite::{Connection, params};

/// Durable `SQLite` WAL store owned exclusively by `GravityHub` for pinned projects
/// and session annotations (separate from Antigravity's read-only DB).
pub struct StateDb {
    conn: Connection,
}

impl StateDb {
    pub fn open(path: &Path) -> Result<Self, rusqlite::Error> {
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let conn = Connection::open(path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS pinned_projects (
                project_key TEXT PRIMARY KEY,
                display_path TEXT NOT NULL,
                name TEXT NOT NULL,
                created_at TEXT NOT NULL
            );",
        )?;
        Ok(Self { conn })
    }

    pub fn pin_project(
        &self,
        project_key: &str,
        display_path: &str,
        name: &str,
    ) -> Result<(), rusqlite::Error> {
        self.conn.execute(
            "INSERT OR REPLACE INTO pinned_projects (project_key, display_path, name, created_at) \
             VALUES (?1, ?2, ?3, datetime('now'))",
            params![project_key, display_path, name],
        )?;
        Ok(())
    }

    pub fn list_pinned_projects(&self) -> Result<Vec<(String, String, String)>, rusqlite::Error> {
        let mut stmt = self
            .conn
            .prepare("SELECT project_key, display_path, name FROM pinned_projects ORDER BY name")?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        let mut out = Vec::new();
        for row in rows.flatten() {
            out.push(row);
        }
        Ok(out)
    }
}
