use chrono::{DateTime, Utc};
use gravity_protocol::{
    ProviderKind, RunStatus, SessionOrigin, SessionSummary, normalize_workspace_path,
};
use rusqlite::{Connection, OpenFlags};
use std::path::{Path, PathBuf};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum VaultError {
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
    #[error("sqlite error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("watcher error: {0}")]
    Notify(#[from] notify::Error),
}

#[derive(Debug, Clone)]
pub struct VaultRoots {
    pub app_root: PathBuf,
    pub cli_root: PathBuf,
}

impl VaultRoots {
    pub fn discover_default() -> Option<Self> {
        let home = dirs::home_dir()?;
        let gemini = home.join(".gemini");
        Some(Self {
            app_root: gemini.join("antigravity"),
            cli_root: gemini.join("antigravity-cli"),
        })
    }

    pub fn from_roots(app_root: PathBuf, cli_root: PathBuf) -> Self {
        Self { app_root, cli_root }
    }

    pub fn transcript_path(&self, session_id: &str) -> Option<PathBuf> {
        // Validate session_id has no path traversal separators.
        if session_id.is_empty() || session_id.contains(['/', '\\']) || session_id.contains("..") {
            return None;
        }
        for root in [&self.app_root, &self.cli_root] {
            let candidate = root
                .join("brain")
                .join(session_id)
                .join(".system_generated")
                .join("logs")
                .join("transcript.jsonl");
            if candidate.is_file() {
                return Some(candidate);
            }
        }
        None
    }

    pub fn tasks_dir(&self, session_id: &str) -> Option<PathBuf> {
        if session_id.is_empty() || session_id.contains(['/', '\\']) || session_id.contains("..") {
            return None;
        }
        for root in [&self.app_root, &self.cli_root] {
            let candidate = root
                .join("brain")
                .join(session_id)
                .join(".system_generated")
                .join("tasks");
            if candidate.is_dir() {
                return Some(candidate);
            }
        }
        None
    }

    /// Resolves a user-uploaded media file strictly inside `<root>/brain/<session_id>/.user_uploaded/<filename>`.
    pub fn media_path(&self, session_id: &str, filename: &str) -> Option<PathBuf> {
        if session_id.is_empty()
            || session_id.contains(['/', '\\', '\0'])
            || session_id.contains("..")
            || filename.is_empty()
            || filename.contains(['/', '\\', '\0'])
            || filename.contains("..")
        {
            return None;
        }
        for root in [&self.app_root, &self.cli_root] {
            let candidate = root
                .join("brain")
                .join(session_id)
                .join(".user_uploaded")
                .join(filename);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
        None
    }
}

/// Reads session summaries from an Antigravity `conversation_summaries.db` in strict read-only mode.
pub fn read_summaries_db(
    db_path: &Path,
    default_origin: SessionOrigin,
) -> Result<Vec<SessionSummary>, VaultError> {
    if !db_path.is_file() {
        return Ok(Vec::new());
    }

    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let conn = Connection::open_with_flags(db_path, flags)?;
    let _ = conn.busy_timeout(std::time::Duration::from_millis(250));
    let _ = conn.execute_batch(
        "PRAGMA query_only = ON;
         PRAGMA temp_store = MEMORY;
         PRAGMA cache_size = -8000;
         PRAGMA mmap_size = 268435456;",
    );

    let mut stmt = conn.prepare(
        "SELECT conversation_id, title, preview, step_count, last_modified_time, \
         workspace_uris, status, source, parent_conversation_id, not_fully_idle, project_id \
         FROM conversation_summaries \
         ORDER BY last_modified_time DESC",
    )?;

    let rows = stmt.query_map([], |row| {
        let id: String = row.get(0)?;
        let title: String = row.get(1).unwrap_or_default();
        let preview: String = row.get(2).unwrap_or_default();
        let step_count: i64 = row.get(3).unwrap_or(0);
        let last_modified: String = row.get(4).unwrap_or_default();
        let workspace_uris: String = row.get(5).unwrap_or_default();
        let status_str: String = row.get(6).unwrap_or_default();
        let source_str: String = row.get(7).unwrap_or_default();
        let parent_id: String = row.get(8).unwrap_or_default();
        let not_fully_idle: i64 = row.get(9).unwrap_or(0);
        let project_id: String = row.get(10).unwrap_or_default();
        Ok((
            id,
            title,
            preview,
            step_count,
            last_modified,
            workspace_uris,
            status_str,
            source_str,
            parent_id,
            not_fully_idle,
            project_id,
        ))
    })?;

    let mut out = Vec::new();
    for item in rows {
        let Ok((
            id,
            title,
            preview,
            step_count,
            last_modified,
            workspace_uris,
            status_str,
            source_str,
            parent_id,
            not_fully_idle,
            project_id,
        )) = item
        else {
            continue;
        };

        // Hide internal subagent child conversations from the top-level sidebar.
        if !parent_id.trim().is_empty() {
            continue;
        }
        // Skip empty tombstone entries with zero steps and epoch timestamp.
        if step_count <= 0 && title.trim().is_empty() && preview.trim().is_empty() {
            continue;
        }

        let trimmed_proj_id = project_id.trim();
        let origin = if source_str.contains("CLI") || trimmed_proj_id == "default-cli-project" {
            SessionOrigin::AntigravityCli
        } else if !trimmed_proj_id.is_empty() {
            SessionOrigin::AntigravityApp
        } else {
            default_origin
        };

        let first_uri = parse_first_workspace_uri(&workspace_uris);
        let normalized = first_uri.as_deref().and_then(normalize_workspace_path);
        let cli_dir_key =
            normalize_workspace_path(&crate::registry::ensure_cli_project_dir().to_string_lossy())
                .map(|n| n.group_key);

        let (project_path, project_key, project_name) = match normalized {
            Some(n) => {
                let display_name = if cli_dir_key.as_deref() == Some(n.group_key.as_str()) {
                    "CLI Project".to_string()
                } else {
                    n.project_name
                };
                (Some(n.display_path), n.group_key, display_name)
            }
            None => (None, "__unassigned__".to_string(), "General".to_string()),
        };

        let clean_title = if !title.trim().is_empty() {
            title.trim().to_string()
        } else if !preview.trim().is_empty() {
            truncate_chars(preview.trim(), 80)
        } else if let Some(first_prompt) = db_path
            .parent()
            .and_then(|root| peek_first_user_title(root, &id))
        {
            truncate_chars(&first_prompt, 80)
        } else {
            format!("Session {}", &id[..id.len().min(8)])
        };

        let status = map_cascade_status(&status_str, not_fully_idle != 0);
        let has_background_tasks = not_fully_idle != 0;
        let updated_at = normalize_timestamp(&last_modified);

        out.push(SessionSummary {
            id,
            provider: ProviderKind::Antigravity,
            origin,
            title: clean_title,
            preview: truncate_chars(preview.trim(), 140),
            project_path,
            project_key,
            project_name,
            status,
            step_count: u64::try_from(step_count.max(0)).unwrap_or(0),
            updated_at,
            model: None,
            mode: None,
            thought_level: None,
            context_used: None,
            context_limit: None,
            resumable: true,
            is_live_attached: false,
            has_background_tasks,
            background_tasks: Vec::new(),
            account_id: None,
            account_label: None,
            worktree_path: None,
            worktree_branch: None,
            parent_session_id: None,
            role_label: None,
            is_butler: false,
        });
    }

    Ok(out)
}

fn parse_first_workspace_uri(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed.starts_with('[')
        && let Ok(arr) = serde_json::from_str::<Vec<String>>(trimmed)
    {
        return arr.into_iter().find(|s| !s.trim().is_empty());
    }
    Some(trimmed.to_string())
}

fn map_cascade_status(raw: &str, not_fully_idle: bool) -> RunStatus {
    let upper = raw.to_ascii_uppercase();
    if upper.contains("RUNNING") || upper.contains("GENERATING") {
        RunStatus::Running
    } else if upper.contains("WAITING") || upper.contains("APPROVAL") {
        RunStatus::NeedsApproval
    } else if upper.contains("ERROR") || upper.contains("FAILED") {
        RunStatus::Error
    } else if not_fully_idle && upper.contains("ACTIVE") {
        RunStatus::Running
    } else {
        RunStatus::Idle
    }
}

fn normalize_timestamp(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.starts_with("0001-") {
        return String::new();
    }
    if let Ok(dt) = DateTime::parse_from_rfc3339(trimmed) {
        return dt
            .with_timezone(&Utc)
            .to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
    }
    // SQLite format `2026-11-25 16:17:48.929194+00:00` -> canonical UTC RFC3339 (`Z`)
    let candidate = trimmed.replacen(' ', "T", 1);
    if let Ok(dt) = DateTime::parse_from_rfc3339(&candidate) {
        return dt
            .with_timezone(&Utc)
            .to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
    }
    trimmed.to_string()
}

fn truncate_chars(s: &str, max_chars: usize) -> String {
    let single_line = s.replace(['\r', '\n'], " ");
    let mut out = String::new();
    for (idx, ch) in single_line.chars().enumerate() {
        if idx >= max_chars {
            out.push('…');
            break;
        }
        out.push(ch);
    }
    out
}

/// Fast 64 KiB head-peek of `transcript.jsonl` to recover a readable title from the
/// first `<USER_REQUEST>` when `conversation_summaries.db` has an empty `title` and `preview`.
fn peek_first_user_title(root: &Path, session_id: &str) -> Option<String> {
    use std::io::Read;
    if session_id.is_empty() || session_id.contains(['/', '\\']) || session_id.contains("..") {
        return None;
    }
    let path = root
        .join("brain")
        .join(session_id)
        .join(".system_generated")
        .join("logs")
        .join("transcript.jsonl");
    let mut file = std::fs::File::open(path).ok()?;
    let mut buf = vec![0u8; 65_536];
    let n = file.read(&mut buf).ok()?;
    buf.truncate(n);
    let head = String::from_utf8_lossy(&buf);
    for line in head.lines().take(12) {
        if !line.contains("USER_INPUT") && !line.contains("USER_EXPLICIT") {
            continue;
        }
        let Ok(val) = serde_json::from_str::<serde_json::Value>(line) else {
            continue;
        };
        let Some(content) = val.get("content").and_then(serde_json::Value::as_str) else {
            continue;
        };
        if let Some(req) = crate::transcript::extract_user_request(content) {
            let first_line = req
                .lines()
                .map(|l| l.trim().trim_start_matches('#').trim())
                .find(|l| !l.is_empty())
                .unwrap_or("");
            if !first_line.is_empty() {
                return Some(first_line.to_string());
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_json_array_workspace_uris() {
        let uri = parse_first_workspace_uri(r#"["file:///e%3A/Sach/Test/conmeo"]"#).unwrap();
        let norm = normalize_workspace_path(&uri).unwrap();
        assert_eq!(norm.display_path, r"E:\Sach\Test\conmeo");
        assert_eq!(norm.project_name, "conmeo");
    }

    #[test]
    fn normalizes_sqlite_datetime_to_rfc3339() {
        let ts = normalize_timestamp("2026-11-25 16:17:48.929194+00:00");
        assert!(ts.starts_with("2026-11-25T16:17:48"));
        assert!(ts.ends_with('Z'));
    }

    #[test]
    fn blocks_path_traversal_in_session_id() {
        let roots = VaultRoots::from_roots(PathBuf::from("a"), PathBuf::from("b"));
        assert!(roots.transcript_path("../secret").is_none());
        assert!(roots.transcript_path("foo/bar").is_none());
        assert!(roots.transcript_path(r"foo\bar").is_none());
    }
}
