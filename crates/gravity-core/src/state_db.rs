use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use chrono::Utc;
use gravity_protocol::{
    ApprovalGate, BusMessage, ButlerConfig, ButlerPing, ButlerRecipe, GateDiffSummary, HubSettings,
    PeerNodeConfig, ProviderAccount, ProviderKind, SavedAntigravityAccount, SavedPrompt,
    SessionSummary, TimelineItem,
};
use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};

static PROMPT_ID_SEQ: AtomicU64 = AtomicU64::new(1);

fn next_prompt_id() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| u64::try_from(d.as_nanos()).unwrap_or(u64::MAX));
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
                ON saved_prompts (pinned DESC, updated_at DESC);
             CREATE TABLE IF NOT EXISTS peer_nodes (
                id TEXT PRIMARY KEY,
                label TEXT NOT NULL,
                origin TEXT NOT NULL UNIQUE,
                machine_group TEXT,
                account_email TEXT,
                accent_hex TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS saved_accounts (
                id TEXT PRIMARY KEY,
                label TEXT NOT NULL,
                email TEXT,
                tier_name TEXT,
                active INTEGER NOT NULL DEFAULT 0,
                saved_at TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS harness_sessions (
                id TEXT PRIMARY KEY,
                summary_json TEXT NOT NULL,
                items_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS provider_accounts (
                id TEXT PRIMARY KEY,
                provider TEXT NOT NULL,
                label TEXT NOT NULL,
                email TEXT,
                profile_dir TEXT,
                profile_name TEXT,
                active INTEGER NOT NULL DEFAULT 0,
                is_default INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_provider_accounts_provider
                ON provider_accounts (provider, active DESC, updated_at DESC);
             CREATE TABLE IF NOT EXISTS bus_messages (
                id TEXT PRIMARY KEY,
                from_session_id TEXT NOT NULL,
                from_label TEXT NOT NULL,
                from_provider TEXT NOT NULL,
                to_session_id TEXT NOT NULL,
                to_label TEXT NOT NULL,
                to_provider TEXT NOT NULL,
                kind TEXT NOT NULL,
                text TEXT NOT NULL,
                hop_count INTEGER NOT NULL DEFAULT 1,
                status TEXT NOT NULL DEFAULT 'sent',
                created_at TEXT NOT NULL,
                reply_text TEXT,
                answered_at TEXT
             );
             CREATE INDEX IF NOT EXISTS idx_bus_messages_recent
                ON bus_messages (created_at DESC);
             CREATE TABLE IF NOT EXISTS approval_gates (
                id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL,
                worker_session_id TEXT,
                title TEXT NOT NULL,
                summary TEXT NOT NULL,
                worktree_path TEXT,
                branch_name TEXT,
                base_repo_path TEXT,
                diff_summary_json TEXT,
                checks_summary TEXT,
                status TEXT NOT NULL DEFAULT 'pending',
                created_at TEXT NOT NULL,
                resolved_at TEXT,
                resolution_note TEXT
             );
             CREATE INDEX IF NOT EXISTS idx_approval_gates_status
                ON approval_gates (status, created_at DESC);
             CREATE TABLE IF NOT EXISTS butler_pings (
                id TEXT PRIMARY KEY,
                kind TEXT NOT NULL,
                priority TEXT NOT NULL DEFAULT 'normal',
                title TEXT NOT NULL,
                body TEXT NOT NULL,
                session_id TEXT,
                gate_id TEXT,
                suggested_prompt TEXT,
                dismissed INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_butler_pings_active
                ON butler_pings (dismissed, created_at DESC);
             CREATE TABLE IF NOT EXISTS butler_recipes (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                instruction TEXT NOT NULL,
                interval_mins INTEGER NOT NULL DEFAULT 30,
                enabled INTEGER NOT NULL DEFAULT 0,
                target_node_id TEXT,
                last_run_at TEXT,
                next_run_at TEXT,
                last_status TEXT,
                created_at TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS queued_prompts (
                id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL,
                position INTEGER NOT NULL,
                adapter_text TEXT NOT NULL,
                display_text TEXT NOT NULL,
                images_json TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_queued_prompts_session
                ON queued_prompts (session_id, position ASC);",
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
            let resolved_title =
                explicit_title.map_or_else(|| derive_prompt_title(trimmed), ToOwned::to_owned);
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

    pub fn list_peer_nodes(&self) -> Result<Vec<PeerNodeConfig>, rusqlite::Error> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, label, origin, machine_group, account_email, accent_hex, created_at, updated_at \
             FROM peer_nodes ORDER BY updated_at DESC",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(PeerNodeConfig {
                id: r.get(0)?,
                label: r.get(1)?,
                origin: r.get(2)?,
                machine_group: r.get(3)?,
                account_email: r.get(4)?,
                accent_hex: r.get(5)?,
                created_at: r.get(6)?,
                updated_at: r.get(7)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows.flatten() {
            out.push(row);
        }
        Ok(out)
    }

    pub fn get_peer_node(&self, id: &str) -> Result<Option<PeerNodeConfig>, rusqlite::Error> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, label, origin, machine_group, account_email, accent_hex, created_at, updated_at \
             FROM peer_nodes WHERE id = ?1",
        )?;
        stmt.query_row(params![id], |r| {
            Ok(PeerNodeConfig {
                id: r.get(0)?,
                label: r.get(1)?,
                origin: r.get(2)?,
                machine_group: r.get(3)?,
                account_email: r.get(4)?,
                accent_hex: r.get(5)?,
                created_at: r.get(6)?,
                updated_at: r.get(7)?,
            })
        })
        .optional()
    }

    pub fn upsert_peer_node(
        &mut self,
        id: &str,
        label: &str,
        origin: &str,
        machine_group: Option<&str>,
        account_email: Option<&str>,
        accent_hex: Option<&str>,
    ) -> Result<PeerNodeConfig, rusqlite::Error> {
        let now = Utc::now().to_rfc3339();
        let norm_origin = origin.trim().trim_end_matches('/').to_string();
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let existing_id: Option<String> = tx
            .query_row(
                "SELECT id FROM peer_nodes WHERE lower(origin) = lower(?1) OR id = ?2 LIMIT 1",
                params![&norm_origin, id],
                |r| r.get(0),
            )
            .optional()?;
        let final_id = existing_id.unwrap_or_else(|| id.to_string());
        tx.execute(
            "INSERT INTO peer_nodes (id, label, origin, machine_group, account_email, accent_hex, created_at, updated_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7) \
             ON CONFLICT(id) DO UPDATE SET \
                label = excluded.label, \
                origin = excluded.origin, \
                machine_group = excluded.machine_group, \
                account_email = excluded.account_email, \
                accent_hex = excluded.accent_hex, \
                updated_at = excluded.updated_at",
            params![
                &final_id,
                label.trim(),
                &norm_origin,
                machine_group.map(str::trim).filter(|s| !s.is_empty()),
                account_email.map(str::trim).filter(|s| !s.is_empty()),
                accent_hex.map(str::trim).filter(|s| !s.is_empty()),
                &now
            ],
        )?;
        tx.commit()?;
        self.get_peer_node(&final_id)?
            .ok_or(rusqlite::Error::QueryReturnedNoRows)
    }

    pub fn delete_peer_node(&mut self, id: &str) -> Result<bool, rusqlite::Error> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let changed = tx.execute("DELETE FROM peer_nodes WHERE id = ?1", params![id])?;
        tx.commit()?;
        Ok(changed > 0)
    }

    pub fn list_saved_accounts(&self) -> Result<Vec<SavedAntigravityAccount>, rusqlite::Error> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, label, email, tier_name, active, saved_at FROM saved_accounts ORDER BY active DESC, saved_at DESC",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(SavedAntigravityAccount {
                id: r.get(0)?,
                label: r.get(1)?,
                email: r.get(2)?,
                tier_name: r.get(3)?,
                active: r.get::<_, i64>(4)? != 0,
                saved_at: r.get(5)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows.flatten() {
            out.push(row);
        }
        Ok(out)
    }

    pub fn upsert_saved_account(
        &mut self,
        id: &str,
        label: &str,
        email: Option<&str>,
        tier_name: Option<&str>,
        mark_active: bool,
    ) -> Result<SavedAntigravityAccount, rusqlite::Error> {
        let now = Utc::now().to_rfc3339();
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if mark_active {
            tx.execute("UPDATE saved_accounts SET active = 0", [])?;
        }
        tx.execute(
            "INSERT INTO saved_accounts (id, label, email, tier_name, active, saved_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6) \
             ON CONFLICT(id) DO UPDATE SET \
                label = excluded.label, \
                email = COALESCE(excluded.email, saved_accounts.email), \
                tier_name = COALESCE(excluded.tier_name, saved_accounts.tier_name), \
                active = excluded.active, \
                saved_at = excluded.saved_at",
            params![
                id,
                label.trim(),
                email.map(str::trim).filter(|s| !s.is_empty()),
                tier_name.map(str::trim).filter(|s| !s.is_empty()),
                i64::from(mark_active),
                &now
            ],
        )?;
        tx.commit()?;
        Ok(SavedAntigravityAccount {
            id: id.to_string(),
            label: label.trim().to_string(),
            email: email
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty()),
            tier_name: tier_name
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty()),
            active: mark_active,
            saved_at: now,
        })
    }

    pub fn set_active_saved_account(&mut self, id: &str) -> Result<bool, rusqlite::Error> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute("UPDATE saved_accounts SET active = 0", [])?;
        let changed = tx.execute(
            "UPDATE saved_accounts SET active = 1 WHERE id = ?1",
            params![id],
        )?;
        tx.commit()?;
        Ok(changed > 0)
    }

    pub fn delete_saved_account(&mut self, id: &str) -> Result<bool, rusqlite::Error> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let changed = tx.execute("DELETE FROM saved_accounts WHERE id = ?1", params![id])?;
        tx.commit()?;
        Ok(changed > 0)
    }

    pub fn save_harness_session(
        &mut self,
        summary: &SessionSummary,
        items: &[TimelineItem],
    ) -> Result<(), rusqlite::Error> {
        let summary_json = serde_json::to_string(summary).unwrap_or_else(|_| "{}".to_string());
        let items_json = serde_json::to_string(items).unwrap_or_else(|_| "[]".to_string());
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute(
            "INSERT INTO harness_sessions (id, summary_json, items_json, updated_at) \
             VALUES (?1, ?2, ?3, ?4) \
             ON CONFLICT(id) DO UPDATE SET \
                summary_json = excluded.summary_json, \
                items_json = excluded.items_json, \
                updated_at = excluded.updated_at",
            params![&summary.id, summary_json, items_json, &summary.updated_at],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn list_harness_sessions(
        &self,
    ) -> Result<Vec<(SessionSummary, Vec<TimelineItem>)>, rusqlite::Error> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT summary_json, items_json FROM harness_sessions ORDER BY updated_at DESC LIMIT 200",
        )?;
        let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        let mut out = Vec::new();
        for row in rows.flatten() {
            if let Ok(summary) = serde_json::from_str::<SessionSummary>(&row.0) {
                let items = serde_json::from_str::<Vec<TimelineItem>>(&row.1).unwrap_or_default();
                out.push((summary, items));
            }
        }
        Ok(out)
    }

    // ── Per-Harness Provider Accounts (Chặng A) ──────────────────────────────

    pub fn list_provider_accounts(
        &self,
        provider_filter: Option<ProviderKind>,
    ) -> Result<Vec<ProviderAccount>, rusqlite::Error> {
        let mut out = Vec::new();
        let sql = match provider_filter {
            Some(_) => {
                "SELECT id, provider, label, email, profile_dir, profile_name, active, is_default, created_at, updated_at \
                 FROM provider_accounts WHERE provider = ?1 ORDER BY active DESC, is_default DESC, updated_at DESC"
            }
            None => {
                "SELECT id, provider, label, email, profile_dir, profile_name, active, is_default, created_at, updated_at \
                 FROM provider_accounts ORDER BY provider ASC, active DESC, is_default DESC, updated_at DESC"
            }
        };
        let mut stmt = self.conn.prepare_cached(sql)?;
        let map_row = |r: &rusqlite::Row<'_>| -> Result<ProviderAccount, rusqlite::Error> {
            let prov_str: String = r.get(1)?;
            let provider = serde_json::from_str::<ProviderKind>(&format!("\"{prov_str}\""))
                .unwrap_or(ProviderKind::Antigravity);
            Ok(ProviderAccount {
                id: r.get(0)?,
                provider,
                label: r.get(2)?,
                email: r.get(3)?,
                profile_dir: r.get(4)?,
                profile_name: r.get(5)?,
                active: r.get::<_, i64>(6)? != 0,
                is_default: r.get::<_, i64>(7)? != 0,
                created_at: r.get(8)?,
                updated_at: r.get(9)?,
            })
        };
        if let Some(p) = provider_filter {
            let key = serde_json::to_string(&p)
                .unwrap_or_else(|_| "\"antigravity\"".into())
                .trim_matches('"')
                .to_string();
            let rows = stmt.query_map(params![key], map_row)?;
            for row in rows.flatten() {
                out.push(row);
            }
        } else {
            let rows = stmt.query_map([], map_row)?;
            for row in rows.flatten() {
                out.push(row);
            }
        }
        Ok(out)
    }

    pub fn get_provider_account(
        &self,
        id: &str,
    ) -> Result<Option<ProviderAccount>, rusqlite::Error> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, provider, label, email, profile_dir, profile_name, active, is_default, created_at, updated_at \
             FROM provider_accounts WHERE id = ?1",
        )?;
        stmt.query_row(params![id], |r| {
            let prov_str: String = r.get(1)?;
            let provider = serde_json::from_str::<ProviderKind>(&format!("\"{prov_str}\""))
                .unwrap_or(ProviderKind::Antigravity);
            Ok(ProviderAccount {
                id: r.get(0)?,
                provider,
                label: r.get(2)?,
                email: r.get(3)?,
                profile_dir: r.get(4)?,
                profile_name: r.get(5)?,
                active: r.get::<_, i64>(6)? != 0,
                is_default: r.get::<_, i64>(7)? != 0,
                created_at: r.get(8)?,
                updated_at: r.get(9)?,
            })
        })
        .optional()
    }

    #[allow(clippy::too_many_arguments)]
    pub fn upsert_provider_account(
        &mut self,
        id: &str,
        provider: ProviderKind,
        label: &str,
        email: Option<&str>,
        profile_dir: Option<&str>,
        profile_name: Option<&str>,
        mark_active: bool,
        is_default: bool,
    ) -> Result<ProviderAccount, rusqlite::Error> {
        let now = Utc::now().to_rfc3339();
        let prov_key = serde_json::to_string(&provider)
            .unwrap_or_else(|_| "\"antigravity\"".into())
            .trim_matches('"')
            .to_string();
        let email_clean = email.map(str::trim).filter(|s| !s.is_empty());
        let dir_clean = profile_dir.map(str::trim).filter(|s| !s.is_empty());
        let name_clean = profile_name.map(str::trim).filter(|s| !s.is_empty());

        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if mark_active {
            tx.execute(
                "UPDATE provider_accounts SET active = 0 WHERE provider = ?1",
                params![&prov_key],
            )?;
        }
        tx.execute(
            "INSERT INTO provider_accounts (id, provider, label, email, profile_dir, profile_name, active, is_default, created_at, updated_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9) \
             ON CONFLICT(id) DO UPDATE SET \
                label = excluded.label, \
                email = excluded.email, \
                profile_dir = excluded.profile_dir, \
                profile_name = excluded.profile_name, \
                active = excluded.active, \
                updated_at = excluded.updated_at",
            params![
                id,
                &prov_key,
                label.trim(),
                email_clean,
                dir_clean,
                name_clean,
                i64::from(mark_active),
                i64::from(is_default),
                &now
            ],
        )?;
        tx.commit()?;
        Ok(ProviderAccount {
            id: id.to_string(),
            provider,
            label: label.trim().to_string(),
            email: email_clean.map(ToString::to_string),
            profile_dir: dir_clean.map(ToString::to_string),
            profile_name: name_clean.map(ToString::to_string),
            active: mark_active,
            is_default,
            created_at: now.clone(),
            updated_at: now,
        })
    }

    pub fn set_active_provider_account(&mut self, id: &str) -> Result<bool, rusqlite::Error> {
        let Some(acc) = self.get_provider_account(id)? else {
            return Ok(false);
        };
        let prov_key = serde_json::to_string(&acc.provider)
            .unwrap_or_else(|_| "\"antigravity\"".into())
            .trim_matches('"')
            .to_string();
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute(
            "UPDATE provider_accounts SET active = 0 WHERE provider = ?1",
            params![&prov_key],
        )?;
        let changed = tx.execute(
            "UPDATE provider_accounts SET active = 1, updated_at = ?2 WHERE id = ?1",
            params![id, Utc::now().to_rfc3339()],
        )?;
        tx.commit()?;
        Ok(changed > 0)
    }

    pub fn delete_provider_account(&mut self, id: &str) -> Result<bool, rusqlite::Error> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let changed = tx.execute("DELETE FROM provider_accounts WHERE id = ?1", params![id])?;
        tx.commit()?;
        Ok(changed > 0)
    }

    // ── Cross-Harness Bus Messages (Chặng B) ─────────────────────────────────

    pub fn record_bus_message(&mut self, msg: &BusMessage) -> Result<(), rusqlite::Error> {
        let from_p = serde_json::to_string(&msg.from_provider)
            .unwrap_or_else(|_| "\"antigravity\"".into())
            .trim_matches('"')
            .to_string();
        let to_p = serde_json::to_string(&msg.to_provider)
            .unwrap_or_else(|_| "\"antigravity\"".into())
            .trim_matches('"')
            .to_string();
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute(
            "INSERT OR REPLACE INTO bus_messages \
             (id, from_session_id, from_label, from_provider, to_session_id, to_label, to_provider, kind, text, hop_count, status, created_at, reply_text, answered_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
            params![
                &msg.id,
                &msg.from_session_id,
                &msg.from_label,
                &from_p,
                &msg.to_session_id,
                &msg.to_label,
                &to_p,
                &msg.kind,
                &msg.text,
                i64::from(msg.hop_count),
                &msg.status,
                &msg.created_at,
                msg.reply_text.as_deref(),
                msg.answered_at.as_deref(),
            ],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn list_bus_messages(&self, limit: usize) -> Result<Vec<BusMessage>, rusqlite::Error> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, from_session_id, from_label, from_provider, to_session_id, to_label, to_provider, kind, text, hop_count, status, created_at, reply_text, answered_at \
             FROM bus_messages ORDER BY created_at DESC LIMIT ?1",
        )?;
        let limit_i64 = i64::try_from(limit).unwrap_or(i64::MAX);
        let rows = stmt.query_map(params![limit_i64], |r| {
            let fp: String = r.get(3)?;
            let tp: String = r.get(6)?;
            Ok(BusMessage {
                id: r.get(0)?,
                from_session_id: r.get(1)?,
                from_label: r.get(2)?,
                from_provider: serde_json::from_str::<ProviderKind>(&format!("\"{fp}\""))
                    .unwrap_or(ProviderKind::Antigravity),
                to_session_id: r.get(4)?,
                to_label: r.get(5)?,
                to_provider: serde_json::from_str::<ProviderKind>(&format!("\"{tp}\""))
                    .unwrap_or(ProviderKind::Antigravity),
                kind: r.get(7)?,
                text: r.get(8)?,
                hop_count: r.get::<_, i64>(9)?.max(0) as u32,
                status: r.get(10)?,
                created_at: r.get(11)?,
                reply_text: r.get(12)?,
                answered_at: r.get(13)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows.flatten() {
            out.push(row);
        }
        Ok(out)
    }

    pub fn count_recent_hops_between(&self, a: &str, b: &str) -> u32 {
        let Ok(mut stmt) = self.conn.prepare_cached(
            "SELECT COUNT(*) FROM bus_messages \
             WHERE ((from_session_id = ?1 AND to_session_id = ?2) OR (from_session_id = ?2 AND to_session_id = ?1)) \
             AND created_at >= datetime('now', '-10 minutes')",
        ) else {
            return 0;
        };
        stmt.query_row(params![a, b], |r| r.get::<_, i64>(0))
            .unwrap_or(0)
            .max(0) as u32
    }

    // ── Human Decision / Merge Gates (Chặng B & C) ───────────────────────────

    pub fn upsert_approval_gate(&mut self, gate: &ApprovalGate) -> Result<(), rusqlite::Error> {
        let diff_json = gate
            .diff_summary
            .as_ref()
            .and_then(|d| serde_json::to_string(d).ok());
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute(
            "INSERT OR REPLACE INTO approval_gates \
             (id, session_id, worker_session_id, title, summary, worktree_path, branch_name, base_repo_path, diff_summary_json, checks_summary, status, created_at, resolved_at, resolution_note) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
            params![
                &gate.id,
                &gate.session_id,
                gate.worker_session_id.as_deref(),
                &gate.title,
                &gate.summary,
                gate.worktree_path.as_deref(),
                gate.branch_name.as_deref(),
                gate.base_repo_path.as_deref(),
                diff_json.as_deref(),
                gate.checks_summary.as_deref(),
                &gate.status,
                &gate.created_at,
                gate.resolved_at.as_deref(),
                gate.resolution_note.as_deref(),
            ],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn get_approval_gate(&self, id: &str) -> Result<Option<ApprovalGate>, rusqlite::Error> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, session_id, worker_session_id, title, summary, worktree_path, branch_name, base_repo_path, diff_summary_json, checks_summary, status, created_at, resolved_at, resolution_note \
             FROM approval_gates WHERE id = ?1",
        )?;
        stmt.query_row(params![id], |r| {
            let diff_str: Option<String> = r.get(8)?;
            let diff_summary =
                diff_str.and_then(|s| serde_json::from_str::<GateDiffSummary>(&s).ok());
            Ok(ApprovalGate {
                id: r.get(0)?,
                session_id: r.get(1)?,
                worker_session_id: r.get(2)?,
                title: r.get(3)?,
                summary: r.get(4)?,
                worktree_path: r.get(5)?,
                branch_name: r.get(6)?,
                base_repo_path: r.get(7)?,
                diff_summary,
                checks_summary: r.get(9)?,
                status: r.get(10)?,
                created_at: r.get(11)?,
                resolved_at: r.get(12)?,
                resolution_note: r.get(13)?,
            })
        })
        .optional()
    }

    pub fn list_approval_gates(&self, limit: usize) -> Result<Vec<ApprovalGate>, rusqlite::Error> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, session_id, worker_session_id, title, summary, worktree_path, branch_name, base_repo_path, diff_summary_json, checks_summary, status, created_at, resolved_at, resolution_note \
             FROM approval_gates ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, created_at DESC LIMIT ?1",
        )?;
        let limit_i64 = i64::try_from(limit).unwrap_or(i64::MAX);
        let rows = stmt.query_map(params![limit_i64], |r| {
            let diff_str: Option<String> = r.get(8)?;
            let diff_summary =
                diff_str.and_then(|s| serde_json::from_str::<GateDiffSummary>(&s).ok());
            Ok(ApprovalGate {
                id: r.get(0)?,
                session_id: r.get(1)?,
                worker_session_id: r.get(2)?,
                title: r.get(3)?,
                summary: r.get(4)?,
                worktree_path: r.get(5)?,
                branch_name: r.get(6)?,
                base_repo_path: r.get(7)?,
                diff_summary,
                checks_summary: r.get(9)?,
                status: r.get(10)?,
                created_at: r.get(11)?,
                resolved_at: r.get(12)?,
                resolution_note: r.get(13)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows.flatten() {
            out.push(row);
        }
        Ok(out)
    }

    // ── Butler Configuration (Chặng C) ───────────────────────────────────────

    pub fn get_butler_config(&self) -> ButlerConfig {
        let Ok(mut stmt) = self
            .conn
            .prepare_cached("SELECT value FROM hub_settings WHERE key = 'butler_config_v1'")
        else {
            return ButlerConfig::default();
        };
        let raw: Option<String> = stmt.query_row([], |r| r.get(0)).ok();
        raw.and_then(|s| serde_json::from_str::<ButlerConfig>(&s).ok())
            .unwrap_or_default()
    }

    pub fn save_butler_config(&mut self, cfg: &ButlerConfig) -> Result<(), rusqlite::Error> {
        let serialized = serde_json::to_string(cfg).unwrap_or_else(|_| "{}".to_string());
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute(
            "INSERT OR REPLACE INTO hub_settings (key, value, updated_at) \
             VALUES ('butler_config_v1', ?1, datetime('now'))",
            params![serialized],
        )?;
        tx.commit()?;
        Ok(())
    }

    // ── Poke-Style Proactive Pings & Plain-Language Recipes (v48) ────────────

    pub fn insert_butler_ping(&mut self, ping: &ButlerPing) -> Result<(), rusqlite::Error> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute(
            "INSERT OR REPLACE INTO butler_pings \
             (id, kind, priority, title, body, session_id, gate_id, suggested_prompt, dismissed, created_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                &ping.id,
                &ping.kind,
                &ping.priority,
                &ping.title,
                &ping.body,
                ping.session_id.as_deref(),
                ping.gate_id.as_deref(),
                ping.suggested_prompt.as_deref(),
                i64::from(ping.dismissed),
                &ping.created_at,
            ],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn list_butler_pings(
        &self,
        include_dismissed: bool,
        limit: usize,
    ) -> Result<Vec<ButlerPing>, rusqlite::Error> {
        let sql = if include_dismissed {
            "SELECT id, kind, priority, title, body, session_id, gate_id, suggested_prompt, dismissed, created_at \
             FROM butler_pings ORDER BY created_at DESC LIMIT ?1"
        } else {
            "SELECT id, kind, priority, title, body, session_id, gate_id, suggested_prompt, dismissed, created_at \
             FROM butler_pings WHERE dismissed = 0 ORDER BY CASE priority WHEN 'urgent' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, created_at DESC LIMIT ?1"
        };
        let mut stmt = self.conn.prepare_cached(sql)?;
        let limit_i64 = i64::try_from(limit).unwrap_or(i64::MAX);
        let rows = stmt.query_map(params![limit_i64], |r| {
            Ok(ButlerPing {
                id: r.get(0)?,
                kind: r.get(1)?,
                priority: r.get(2)?,
                title: r.get(3)?,
                body: r.get(4)?,
                session_id: r.get(5)?,
                gate_id: r.get(6)?,
                suggested_prompt: r.get(7)?,
                dismissed: r.get::<_, i64>(8)? != 0,
                created_at: r.get(9)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows.flatten() {
            out.push(row);
        }
        Ok(out)
    }

    pub fn dismiss_butler_ping(&mut self, id: &str) -> Result<bool, rusqlite::Error> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let changed = tx.execute(
            "UPDATE butler_pings SET dismissed = 1 WHERE id = ?1",
            params![id],
        )?;
        tx.commit()?;
        Ok(changed > 0)
    }

    pub fn dismiss_all_butler_pings(&mut self) -> Result<usize, rusqlite::Error> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let changed = tx.execute(
            "UPDATE butler_pings SET dismissed = 1 WHERE dismissed = 0",
            [],
        )?;
        tx.commit()?;
        Ok(changed)
    }

    pub fn list_butler_recipes(&self) -> Result<Vec<ButlerRecipe>, rusqlite::Error> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, title, instruction, interval_mins, enabled, target_node_id, last_run_at, next_run_at, last_status, created_at \
             FROM butler_recipes ORDER BY enabled DESC, created_at ASC",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(ButlerRecipe {
                id: r.get(0)?,
                title: r.get(1)?,
                instruction: r.get(2)?,
                interval_mins: r.get::<_, i64>(3)?.max(1) as u32,
                enabled: r.get::<_, i64>(4)? != 0,
                target_node_id: r.get(5)?,
                last_run_at: r.get(6)?,
                next_run_at: r.get(7)?,
                last_status: r.get(8)?,
                created_at: r.get(9)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows.flatten() {
            out.push(row);
        }
        Ok(out)
    }

    pub fn get_butler_recipe(&self, id: &str) -> Result<Option<ButlerRecipe>, rusqlite::Error> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, title, instruction, interval_mins, enabled, target_node_id, last_run_at, next_run_at, last_status, created_at \
             FROM butler_recipes WHERE id = ?1",
        )?;
        stmt.query_row(params![id], |r| {
            Ok(ButlerRecipe {
                id: r.get(0)?,
                title: r.get(1)?,
                instruction: r.get(2)?,
                interval_mins: r.get::<_, i64>(3)?.max(1) as u32,
                enabled: r.get::<_, i64>(4)? != 0,
                target_node_id: r.get(5)?,
                last_run_at: r.get(6)?,
                next_run_at: r.get(7)?,
                last_status: r.get(8)?,
                created_at: r.get(9)?,
            })
        })
        .optional()
    }

    pub fn upsert_butler_recipe(&mut self, recipe: &ButlerRecipe) -> Result<(), rusqlite::Error> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute(
            "INSERT INTO butler_recipes \
             (id, title, instruction, interval_mins, enabled, target_node_id, last_run_at, next_run_at, last_status, created_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10) \
             ON CONFLICT(id) DO UPDATE SET \
                title = excluded.title, \
                instruction = excluded.instruction, \
                interval_mins = excluded.interval_mins, \
                enabled = excluded.enabled, \
                target_node_id = excluded.target_node_id, \
                last_run_at = excluded.last_run_at, \
                next_run_at = excluded.next_run_at, \
                last_status = excluded.last_status",
            params![
                &recipe.id,
                &recipe.title,
                &recipe.instruction,
                i64::from(recipe.interval_mins.max(5)),
                i64::from(recipe.enabled),
                recipe.target_node_id.as_deref(),
                recipe.last_run_at.as_deref(),
                recipe.next_run_at.as_deref(),
                recipe.last_status.as_deref(),
                &recipe.created_at,
            ],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn delete_butler_recipe(&mut self, id: &str) -> Result<bool, rusqlite::Error> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let changed = tx.execute("DELETE FROM butler_recipes WHERE id = ?1", params![id])?;
        tx.commit()?;
        Ok(changed > 0)
    }

    pub(crate) fn list_all_queued_prompts(
        &self,
    ) -> Result<Vec<(String, crate::QueuedPromptEntry)>, rusqlite::Error> {
        let mut stmt = self.conn.prepare(
            "SELECT session_id, id, adapter_text, display_text, images_json, created_at \
             FROM queued_prompts ORDER BY session_id ASC, position ASC",
        )?;
        let rows = stmt.query_map([], |r| {
            let session_id: String = r.get(0)?;
            let id: String = r.get(1)?;
            let adapter_text: String = r.get(2)?;
            let display_text: String = r.get(3)?;
            let images_json: String = r.get(4)?;
            let created_at: String = r.get(5)?;
            let images = serde_json::from_str(&images_json).unwrap_or_default();
            Ok((
                session_id,
                crate::QueuedPromptEntry {
                    id,
                    adapter_text,
                    display_text,
                    images,
                    created_at,
                },
            ))
        })?;
        rows.collect()
    }

    pub(crate) fn replace_session_queue(
        &mut self,
        session_id: &str,
        entries: &[crate::QueuedPromptEntry],
    ) -> Result<(), rusqlite::Error> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute(
            "DELETE FROM queued_prompts WHERE session_id = ?1",
            params![session_id],
        )?;
        for (idx, entry) in entries.iter().enumerate() {
            let images_json =
                serde_json::to_string(&entry.images).unwrap_or_else(|_| "[]".to_string());
            tx.execute(
                "INSERT INTO queued_prompts \
                 (id, session_id, position, adapter_text, display_text, images_json, created_at) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    &entry.id,
                    session_id,
                    i64::try_from(idx).unwrap_or(i64::MAX),
                    &entry.adapter_text,
                    &entry.display_text,
                    &images_json,
                    &entry.created_at,
                ],
            )?;
        }
        tx.commit()?;
        Ok(())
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

    #[test]
    fn peer_nodes_accounts_and_harness_sessions_persist() {
        let dir = tempfile::tempdir().expect("tempdir");
        let db_path = dir.path().join("state.db");

        {
            let mut db = StateDb::open(&db_path).expect("open db");

            // 1. Peer nodes CRUD
            let peer = db
                .upsert_peer_node(
                    "node_vps01",
                    "VPS-SG",
                    "https://hub2.holilihu.online",
                    Some("Cloud"),
                    Some("acc2@example.com"),
                    Some("#60a5fa"),
                )
                .expect("upsert peer");
            assert_eq!(peer.id, "node_vps01");
            assert_eq!(peer.label, "VPS-SG");
            assert_eq!(db.list_peer_nodes().expect("list peers").len(), 1);
            assert_eq!(
                db.get_peer_node("node_vps01")
                    .expect("get peer")
                    .expect("present")
                    .origin,
                "https://hub2.holilihu.online"
            );

            // 2. Saved accounts CRUD + exclusive active switch
            let acc1 = db
                .upsert_saved_account(
                    "acc_1",
                    "Main Pro",
                    Some("main@example.com"),
                    Some("Google AI Pro"),
                    true,
                )
                .expect("upsert acc1");
            let acc2 = db
                .upsert_saved_account(
                    "acc_2",
                    "Alt Ultra",
                    Some("alt@example.com"),
                    Some("Google AI Ultra"),
                    false,
                )
                .expect("upsert acc2");
            assert!(acc1.active);
            assert!(!acc2.active);
            assert!(db.set_active_saved_account("acc_2").expect("switch active"));
            let accounts = db.list_saved_accounts().expect("list accounts");
            assert_eq!(accounts.len(), 2);
            assert!(accounts.iter().any(|a| a.id == "acc_2" && a.active));
            assert!(accounts.iter().any(|a| a.id == "acc_1" && !a.active));

            // 3. Multi-harness session persistence
            let summary = SessionSummary {
                id: "cc-test-001".to_string(),
                provider: gravity_protocol::ProviderKind::ClaudeCode,
                origin: gravity_protocol::SessionOrigin::ClaudeCode,
                title: "Refactor auth flow".to_string(),
                preview: "Done".to_string(),
                project_path: Some("E:/Sach/Test/GravityHub".to_string()),
                project_key: "e:/sach/test/gravityhub".to_string(),
                project_name: "GravityHub".to_string(),
                status: gravity_protocol::RunStatus::Idle,
                step_count: 2,
                updated_at: "2026-11-30T05:00:00Z".to_string(),
                model: Some("claude-sonnet-4-6".to_string()),
                mode: Some("turbo".to_string()),
                thought_level: Some("high".to_string()),
                context_used: None,
                context_limit: None,
                resumable: true,
                is_live_attached: false,
                has_background_tasks: false,
                background_tasks: Vec::new(),
                account_id: None,
                account_label: None,
                worktree_path: None,
                worktree_branch: None,
                parent_session_id: None,
                role_label: None,
                is_butler: false,
            };
            let item = TimelineItem {
                id: "item-1".to_string(),
                step_index: 1,
                timestamp: "2026-11-30T05:00:00Z".to_string(),
                payload: gravity_protocol::TimelineItemKind::UserMessage {
                    text: "Refactor auth flow".to_string(),
                    images: Vec::new(),
                },
            };
            db.save_harness_session(&summary, &[item])
                .expect("save harness session");
        }

        // Verify persistence after reopen
        let mut reopened = StateDb::open(&db_path).expect("reopen");
        assert_eq!(reopened.list_peer_nodes().expect("peers").len(), 1);
        assert_eq!(reopened.list_saved_accounts().expect("accounts").len(), 2);
        let sessions = reopened.list_harness_sessions().expect("harness sessions");
        assert_eq!(sessions.len(), 1);
        assert_eq!(sessions[0].0.id, "cc-test-001");
        assert_eq!(
            sessions[0].0.provider,
            gravity_protocol::ProviderKind::ClaudeCode
        );
        assert_eq!(sessions[0].1.len(), 1);

        assert!(reopened.delete_peer_node("node_vps01").expect("del peer"));
        assert!(reopened.delete_saved_account("acc_1").expect("del acc"));
        assert_eq!(
            reopened.list_peer_nodes().expect("peers after del").len(),
            0
        );
        assert_eq!(
            reopened
                .list_saved_accounts()
                .expect("accs after del")
                .len(),
            1
        );
    }

    #[test]
    fn provider_accounts_bus_gates_and_butler_config_persist() {
        let dir = tempfile::tempdir().expect("tempdir");
        let db_path = dir.path().join("state.db");

        {
            let mut db = StateDb::open(&db_path).expect("open db");

            let c1 = db
                .upsert_provider_account(
                    "pacc_cc_1",
                    ProviderKind::ClaudeCode,
                    "Claude Work",
                    Some("work@example.com"),
                    Some("C:/Users/Admin/.gravity-hub/accounts/claude_code/work"),
                    None,
                    true,
                    false,
                )
                .expect("upsert c1");
            let c2 = db
                .upsert_provider_account(
                    "pacc_cc_2",
                    ProviderKind::ClaudeCode,
                    "Claude Personal",
                    None,
                    Some("C:/Users/Admin/.gravity-hub/accounts/claude_code/personal"),
                    None,
                    false,
                    false,
                )
                .expect("upsert c2");
            assert!(c1.active);
            assert!(!c2.active);
            assert!(db.set_active_provider_account("pacc_cc_2").expect("switch"));
            let cc_list = db
                .list_provider_accounts(Some(ProviderKind::ClaudeCode))
                .expect("list cc");
            assert_eq!(cc_list.len(), 2);
            assert!(cc_list.iter().any(|a| a.id == "pacc_cc_2" && a.active));

            let msg = BusMessage {
                id: "bus_01".to_string(),
                from_session_id: "sess_butler".to_string(),
                from_label: "Quản gia".to_string(),
                from_provider: ProviderKind::Antigravity,
                to_session_id: "sess_codex".to_string(),
                to_label: "Backend Codex".to_string(),
                to_provider: ProviderKind::Codex,
                kind: "message".to_string(),
                text: "Review diff auth.rs".to_string(),
                hop_count: 1,
                status: "delivered".to_string(),
                created_at: Utc::now().to_rfc3339(),
                reply_text: None,
                answered_at: None,
            };
            db.record_bus_message(&msg).expect("record bus");
            assert_eq!(db.list_bus_messages(10).expect("list bus").len(), 1);
            assert_eq!(db.count_recent_hops_between("sess_butler", "sess_codex"), 1);

            let gate = ApprovalGate {
                id: "gate_01".to_string(),
                session_id: "sess_butler".to_string(),
                worker_session_id: Some("sess_codex".to_string()),
                title: "Merge auth refactor".to_string(),
                summary: "All tests pass".to_string(),
                worktree_path: Some("E:/repo/.gravity-worktrees/codex-1".to_string()),
                branch_name: Some("gh/codex-1".to_string()),
                base_repo_path: Some("E:/repo".to_string()),
                diff_summary: Some(GateDiffSummary {
                    files_changed: 3,
                    insertions: 120,
                    deletions: 15,
                    files: vec!["src/auth.rs".to_string()],
                }),
                checks_summary: Some("cargo test: pass".to_string()),
                status: "pending".to_string(),
                created_at: Utc::now().to_rfc3339(),
                resolved_at: None,
                resolution_note: None,
            };
            db.upsert_approval_gate(&gate).expect("upsert gate");
            assert_eq!(db.list_approval_gates(10).expect("list gates").len(), 1);

            let bcfg = ButlerConfig {
                provider: ProviderKind::ClaudeCode,
                max_cross_hops: 8,
                max_parallel_workers: 4,
                ..ButlerConfig::default()
            };
            db.save_butler_config(&bcfg).expect("save butler");
        }

        let reopened = StateDb::open(&db_path).expect("reopen");
        let bcfg = reopened.get_butler_config();
        assert_eq!(bcfg.provider, ProviderKind::ClaudeCode);
        assert_eq!(bcfg.max_cross_hops, 8);
        assert_eq!(bcfg.max_parallel_workers, 4);
        assert_eq!(reopened.list_approval_gates(10).expect("gates").len(), 1);
        assert_eq!(reopened.list_bus_messages(10).expect("bus").len(), 1);

        // Verify v48 Poke Pings & Plain-Language Recipes CRUD
        let mut db2 = StateDb::open(&db_path).expect("reopen rw");
        let ping = ButlerPing {
            id: "ping_1".to_string(),
            kind: "worker_done".to_string(),
            priority: "normal".to_string(),
            title: "Codex xong việc".to_string(),
            body: "Test xanh 100%".to_string(),
            session_id: Some("sess_codex".to_string()),
            gate_id: None,
            suggested_prompt: Some("Tóm tắt diff".to_string()),
            dismissed: false,
            created_at: Utc::now().to_rfc3339(),
        };
        db2.insert_butler_ping(&ping).expect("insert ping");
        assert_eq!(
            db2.list_butler_pings(false, 10).expect("list pings").len(),
            1
        );
        assert!(db2.dismiss_butler_ping("ping_1").expect("dismiss"));
        assert_eq!(
            db2.list_butler_pings(false, 10)
                .expect("after dismiss")
                .len(),
            0
        );

        let recipe = ButlerRecipe {
            id: "rec_1".to_string(),
            title: "Điểm tin 30 phút".to_string(),
            instruction: "Kiểm tra các phiên đang chạy và báo lỗi nếu có.".to_string(),
            interval_mins: 30,
            enabled: true,
            target_node_id: None,
            last_run_at: None,
            next_run_at: None,
            last_status: None,
            created_at: Utc::now().to_rfc3339(),
        };
        db2.upsert_butler_recipe(&recipe).expect("upsert recipe");
        assert_eq!(db2.list_butler_recipes().expect("list recipes").len(), 1);
        assert!(db2.delete_butler_recipe("rec_1").expect("del recipe"));
    }
}
