use std::fs::File;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};

use chrono::{DateTime, Utc};
use gravity_protocol::{
    ProviderKind, RunStatus, SessionOrigin, SessionSummary, normalize_workspace_path,
};
use rusqlite::{Connection, OpenFlags};
use serde_json::Value;

/// Fast, bounded read-only scanner for local Claude Code (`~/.claude/projects/*/*.jsonl`),
/// Codex (`~/.codex/sessions/*/*/*/*.jsonl`), `OpenCode` (`~/.local/share/opencode/opencode.db`),
/// Neko Core (`~/.neko/sessions/*`), plus scoped `GravityHub` per-nick directories.
pub fn scan_external_harness_history(max_per_provider: usize) -> Vec<SessionSummary> {
    let mut out = Vec::new();
    let Some(home) = dirs::home_dir() else {
        return out;
    };

    out.extend(scan_claude_history(
        &home.join(".claude").join("projects"),
        max_per_provider,
        "Mặc định",
    ));
    out.extend(scan_codex_history(
        &home.join(".codex").join("sessions"),
        max_per_provider,
        "Mặc định",
    ));
    out.extend(scan_opencode_sqlite(
        &home
            .join(".local")
            .join("share")
            .join("opencode")
            .join("opencode.db"),
        max_per_provider,
        "Mặc định",
    ));
    out.extend(scan_neko_history(&home, max_per_provider));

    // Also scan isolated per-nick directories under ~/.gravity-hub/accounts/
    let accounts_root = home.join(".gravity-hub").join("accounts");
    if let Ok(entries) = std::fs::read_dir(accounts_root.join("claude_code")) {
        for entry in entries.flatten() {
            let dir = entry.path();
            if dir.is_dir() {
                let nick = entry.file_name().to_string_lossy().to_string();
                out.extend(scan_claude_history(&dir.join("projects"), 10, &nick));
            }
        }
    }
    if let Ok(entries) = std::fs::read_dir(accounts_root.join("codex")) {
        for entry in entries.flatten() {
            let dir = entry.path();
            if dir.is_dir() {
                let nick = entry.file_name().to_string_lossy().to_string();
                out.extend(scan_codex_history(&dir.join("sessions"), 10, &nick));
            }
        }
    }
    if let Ok(entries) = std::fs::read_dir(accounts_root.join("open_code")) {
        for entry in entries.flatten() {
            let dir = entry.path();
            if dir.is_dir() {
                let nick = entry.file_name().to_string_lossy().to_string();
                let db = dir.join("data").join("opencode").join("opencode.db");
                out.extend(scan_opencode_sqlite(&db, 10, &nick));
            }
        }
    }

    out
}

fn collect_recent_jsonl_files(root: &Path, max_depth: usize, limit: usize) -> Vec<(PathBuf, i64)> {
    if !root.is_dir() {
        return Vec::new();
    }
    let mut found = Vec::new();
    let mut stack = vec![(root.to_path_buf(), 0usize)];
    while let Some((dir, depth)) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                if depth < max_depth {
                    stack.push((path, depth + 1));
                }
            } else if path.extension().and_then(|e| e.to_str()) == Some("jsonl")
                && let Ok(meta) = entry.metadata()
                && let Ok(modified) = meta.modified()
            {
                let dt: DateTime<Utc> = modified.into();
                found.push((path, dt.timestamp()));
            }
        }
    }
    found.sort_by_key(|b| std::cmp::Reverse(b.1));
    found.truncate(limit);
    found
}

fn scan_claude_history(
    projects_dir: &Path,
    limit: usize,
    account_label: &str,
) -> Vec<SessionSummary> {
    let files = collect_recent_jsonl_files(projects_dir, 2, limit * 2);
    let mut out = Vec::new();

    for (path, mtime) in files {
        if out.len() >= limit {
            break;
        }
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        // Skip sidechain / agent subfiles
        if stem.starts_with("agent-") || stem.len() < 8 {
            continue;
        }
        let Ok(file) = File::open(&path) else {
            continue;
        };
        let reader = BufReader::new(file);
        let mut cwd: Option<String> = None;
        let mut first_prompt: Option<String> = None;
        let mut model: Option<String> = None;
        let mut steps: u64 = 0;

        for line in reader.lines().take(80).flatten() {
            let Ok(v) = serde_json::from_str::<Value>(&line) else {
                continue;
            };
            steps += 1;
            if cwd.is_none()
                && let Some(c) = v.get("cwd").and_then(Value::as_str)
                && !c.trim().is_empty()
            {
                cwd = Some(c.to_string());
            }
            if model.is_none()
                && let Some(m) = v.pointer("/message/model").and_then(Value::as_str)
            {
                model = Some(m.to_string());
            }
            if first_prompt.is_none()
                && v.get("type").and_then(Value::as_str) == Some("user")
                && let Some(text) = extract_claude_user_text(&v)
            {
                first_prompt = Some(text);
            }
            if cwd.is_some() && first_prompt.is_some() && model.is_some() {
                break;
            }
        }

        let Some(title_raw) = first_prompt else {
            continue;
        };
        let norm = cwd.as_deref().and_then(normalize_workspace_path);
        let (project_path, project_key, project_name) = match norm {
            Some(n) => (Some(n.display_path), n.group_key, n.project_name),
            None => (
                None,
                "claude-external".to_string(),
                "Claude Code".to_string(),
            ),
        };

        let updated_at = DateTime::<Utc>::from_timestamp(mtime, 0)
            .unwrap_or_else(Utc::now)
            .to_rfc3339();
        let title = compact_title(&title_raw, 68);

        out.push(SessionSummary {
            id: stem.to_string(),
            provider: ProviderKind::ClaudeCode,
            origin: SessionOrigin::ClaudeCode,
            title: title.clone(),
            preview: title,
            project_path,
            project_key,
            project_name,
            status: RunStatus::Idle,
            step_count: steps.max(1),
            updated_at,
            model,
            mode: Some("turbo".to_string()),
            thought_level: Some("high".to_string()),
            context_used: None,
            context_limit: None,
            resumable: true,
            is_live_attached: false,
            has_background_tasks: false,
            background_tasks: Vec::new(),
            account_id: None,
            account_label: Some(account_label.to_string()),
            worktree_path: None,
            worktree_branch: None,
            parent_session_id: None,
            role_label: None,
            is_butler: false,
        });
    }

    out
}

fn scan_codex_history(
    sessions_dir: &Path,
    limit: usize,
    account_label: &str,
) -> Vec<SessionSummary> {
    let files = collect_recent_jsonl_files(sessions_dir, 4, limit * 2);
    let mut out = Vec::new();

    for (path, mtime) in files {
        if out.len() >= limit {
            break;
        }
        let Ok(file) = File::open(&path) else {
            continue;
        };
        let reader = BufReader::new(file);
        let mut session_id: Option<String> = None;
        let mut cwd: Option<String> = None;
        let mut first_prompt: Option<String> = None;
        let mut model: Option<String> = None;
        let mut steps: u64 = 0;

        for line in reader.lines().take(60).flatten() {
            let Ok(v) = serde_json::from_str::<Value>(&line) else {
                continue;
            };
            steps += 1;
            let kind = v.get("type").and_then(Value::as_str).unwrap_or("");
            if kind == "session_meta" {
                if let Some(id) = v.pointer("/payload/id").and_then(Value::as_str) {
                    session_id = Some(id.to_string());
                }
                if let Some(c) = v.pointer("/payload/cwd").and_then(Value::as_str) {
                    cwd = Some(c.to_string());
                }
                if let Some(m) = v.pointer("/payload/model").and_then(Value::as_str) {
                    model = Some(m.to_string());
                }
            } else if first_prompt.is_none()
                && kind == "event_msg"
                && v.pointer("/payload/type").and_then(Value::as_str) == Some("user_message")
                && let Some(msg) = v.pointer("/payload/message").and_then(Value::as_str)
            {
                let trimmed = msg.trim();
                if trimmed.contains("[GRAVITYHUB CHIEF-OF-STAFF BRIEF]") {
                    first_prompt = None;
                    session_id = None;
                    break;
                }
                if !trimmed.is_empty()
                    && !trimmed.starts_with("<environment_context>")
                    && !trimmed.starts_with("# AGENTS.md instructions")
                    && !trimmed.starts_with("<INSTRUCTIONS>")
                    && !trimmed.starts_with("<permissions instructions>")
                    && !trimmed.starts_with("<collaboration_mode>")
                {
                    first_prompt = Some(trimmed.to_string());
                }
            } else if first_prompt.is_none()
                && kind == "response_item"
                && v.pointer("/payload/role").and_then(Value::as_str) == Some("user")
                && let Some(arr) = v.pointer("/payload/content").and_then(Value::as_array)
            {
                let mut skip_butler_file = false;
                for item in arr {
                    if let Some(t) = item.get("text").and_then(Value::as_str) {
                        let trimmed = t.trim();
                        if trimmed.contains("[GRAVITYHUB CHIEF-OF-STAFF BRIEF]") {
                            skip_butler_file = true;
                            break;
                        }
                        if !trimmed.is_empty()
                            && !trimmed.starts_with("<environment_context>")
                            && !trimmed.starts_with("# AGENTS.md instructions")
                            && !trimmed.starts_with("<INSTRUCTIONS>")
                            && !trimmed.starts_with("<permissions instructions>")
                            && !trimmed.starts_with("<collaboration_mode>")
                        {
                            first_prompt = Some(trimmed.to_string());
                            break;
                        }
                    }
                }
                if skip_butler_file {
                    first_prompt = None;
                    session_id = None;
                    break;
                }
            }
            if session_id.is_some() && cwd.is_some() && first_prompt.is_some() {
                break;
            }
        }

        let Some(sid) = session_id else {
            continue;
        };
        let Some(title_raw) = first_prompt else {
            continue;
        };
        let norm = cwd.as_deref().and_then(normalize_workspace_path);
        let (project_path, project_key, project_name) = match norm {
            Some(n) => (Some(n.display_path), n.group_key, n.project_name),
            None => (None, "codex-external".to_string(), "Codex".to_string()),
        };

        let updated_at = DateTime::<Utc>::from_timestamp(mtime, 0)
            .unwrap_or_else(Utc::now)
            .to_rfc3339();
        let title = compact_title(&title_raw, 68);

        out.push(SessionSummary {
            id: sid,
            provider: ProviderKind::Codex,
            origin: SessionOrigin::Codex,
            title: title.clone(),
            preview: title,
            project_path,
            project_key,
            project_name,
            status: RunStatus::Idle,
            step_count: steps.max(1),
            updated_at,
            model: model.or_else(|| Some("gpt-5.4".to_string())),
            mode: Some("auto".to_string()),
            thought_level: Some("high".to_string()),
            context_used: None,
            context_limit: None,
            resumable: true,
            is_live_attached: false,
            has_background_tasks: false,
            background_tasks: Vec::new(),
            account_id: None,
            account_label: Some(account_label.to_string()),
            worktree_path: None,
            worktree_branch: None,
            parent_session_id: None,
            role_label: None,
            is_butler: false,
        });
    }

    out
}

/// Strictly read-only `SQLite` reader for `OpenCode` (`~/.local/share/opencode/opencode.db`).
/// Filters out subagent child threads (`parent_id IS NULL`) and archived sessions.
fn scan_opencode_sqlite(db_path: &Path, limit: usize, account_label: &str) -> Vec<SessionSummary> {
    if !db_path.is_file() || limit == 0 {
        return Vec::new();
    }
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let Ok(conn) = Connection::open_with_flags(db_path, flags) else {
        return Vec::new();
    };
    let _ = conn.busy_timeout(std::time::Duration::from_millis(250));

    let Ok(mut stmt) = conn.prepare(
        "SELECT id, title, directory, time_updated \
         FROM session \
         WHERE parent_id IS NULL AND time_archived IS NULL \
         ORDER BY time_updated DESC \
         LIMIT ?1",
    ) else {
        return Vec::new();
    };

    let limit_i64 = i64::try_from(limit).unwrap_or(i64::MAX);
    let Ok(rows) = stmt.query_map([limit_i64], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, Option<String>>(1)?,
            row.get::<_, Option<String>>(2)?,
            row.get::<_, Option<i64>>(3)?,
        ))
    }) else {
        return Vec::new();
    };

    let mut out = Vec::new();
    for row in rows.flatten() {
        let (id, raw_title, raw_dir, time_updated_ms) = row;
        if id.trim().is_empty() {
            continue;
        }
        let norm = raw_dir.as_deref().and_then(normalize_workspace_path);
        let (project_path, project_key, project_name) = match norm {
            Some(n) => (Some(n.display_path), n.group_key, n.project_name),
            None => (
                None,
                "opencode-external".to_string(),
                "OpenCode".to_string(),
            ),
        };

        let updated_at = time_updated_ms
            .and_then(|ms| {
                if ms > 1_000_000_000_000 {
                    DateTime::<Utc>::from_timestamp_millis(ms)
                } else {
                    DateTime::<Utc>::from_timestamp(ms, 0)
                }
            })
            .unwrap_or_else(Utc::now)
            .to_rfc3339();

        let title = compact_title(
            raw_title
                .as_deref()
                .filter(|t| !t.trim().is_empty())
                .unwrap_or("OpenCode Session"),
            68,
        );

        out.push(SessionSummary {
            id,
            provider: ProviderKind::OpenCode,
            origin: SessionOrigin::OpenCode,
            title: title.clone(),
            preview: title,
            project_path,
            project_key,
            project_name,
            status: RunStatus::Idle,
            step_count: 1,
            updated_at,
            model: None,
            mode: Some("turbo".to_string()),
            thought_level: None,
            context_used: None,
            context_limit: None,
            resumable: true,
            is_live_attached: false,
            has_background_tasks: false,
            background_tasks: Vec::new(),
            account_id: None,
            account_label: Some(account_label.to_string()),
            worktree_path: None,
            worktree_branch: None,
            parent_session_id: None,
            role_label: None,
            is_butler: false,
        });
    }

    out
}

/// Best-effort read-only scanner for local Neko Core JSONL session files if present.
fn scan_neko_history(home: &Path, limit: usize) -> Vec<SessionSummary> {
    let candidates = [
        home.join(".neko").join("sessions"),
        home.join(".local")
            .join("share")
            .join("neko")
            .join("sessions"),
        home.join(".config").join("neko").join("sessions"),
    ];
    let mut out = Vec::new();
    for dir in candidates {
        if out.len() >= limit {
            break;
        }
        let files = collect_recent_jsonl_files(&dir, 2, limit.saturating_sub(out.len()));
        for (path, mtime) in files {
            let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            let Ok(file) = File::open(&path) else {
                continue;
            };
            let reader = BufReader::new(file);
            let mut cwd: Option<String> = None;
            let mut first_prompt: Option<String> = None;
            let mut steps: u64 = 0;
            for line in reader.lines().take(50).flatten() {
                let Ok(v) = serde_json::from_str::<Value>(&line) else {
                    continue;
                };
                steps += 1;
                if cwd.is_none()
                    && let Some(c) = v.get("cwd").and_then(Value::as_str)
                    && !c.trim().is_empty()
                {
                    cwd = Some(c.to_string());
                }
                if first_prompt.is_none()
                    && matches!(v.get("role").and_then(Value::as_str), Some("user"))
                    && let Some(t) = v.get("content").and_then(Value::as_str)
                    && !t.trim().is_empty()
                {
                    first_prompt = Some(t.trim().to_string());
                }
                if cwd.is_some() && first_prompt.is_some() {
                    break;
                }
            }
            let title = compact_title(first_prompt.as_deref().unwrap_or(stem), 68);
            let norm = cwd.as_deref().and_then(normalize_workspace_path);
            let (project_path, project_key, project_name) = match norm {
                Some(n) => (Some(n.display_path), n.group_key, n.project_name),
                None => (None, "neko-external".to_string(), "Neko Core".to_string()),
            };
            let updated_at = DateTime::<Utc>::from_timestamp(mtime, 0)
                .unwrap_or_else(Utc::now)
                .to_rfc3339();
            out.push(SessionSummary {
                id: stem.to_string(),
                provider: ProviderKind::NekoCore,
                origin: SessionOrigin::NekoCore,
                title: title.clone(),
                preview: title,
                project_path,
                project_key,
                project_name,
                status: RunStatus::Idle,
                step_count: steps.max(1),
                updated_at,
                model: None,
                mode: Some("turbo".to_string()),
                thought_level: None,
                context_used: None,
                context_limit: None,
                resumable: true,
                is_live_attached: false,
                has_background_tasks: false,
                background_tasks: Vec::new(),
                account_id: None,
                account_label: Some("Mặc định".to_string()),
                worktree_path: None,
                worktree_branch: None,
                parent_session_id: None,
                role_label: None,
                is_butler: false,
            });
        }
    }
    out
}

fn extract_claude_user_text(v: &Value) -> Option<String> {
    let content = v.pointer("/message/content")?;
    if let Some(s) = content.as_str() {
        let t = s.trim();
        if !t.is_empty() && !t.starts_with('<') {
            return Some(t.to_string());
        }
    }
    if let Some(arr) = content.as_array() {
        for item in arr {
            if item.get("type").and_then(Value::as_str) == Some("text")
                && let Some(t) = item.get("text").and_then(Value::as_str)
            {
                let trimmed = t.trim();
                if !trimmed.is_empty() && !trimmed.starts_with('<') {
                    return Some(trimmed.to_string());
                }
            }
        }
    }
    None
}

fn compact_title(raw: &str, max_chars: usize) -> String {
    let first_line = raw
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("Session");
    let compact: String = first_line.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut chars = compact.chars();
    let taken: String = chars.by_ref().take(max_chars).collect();
    if chars.next().is_some() {
        format!("{}…", taken.trim_end())
    } else {
        taken
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn scans_opencode_sqlite_readonly_and_skips_subagents() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("opencode.db");
        let conn = Connection::open(&db_path).unwrap();
        conn.execute_batch(
            "CREATE TABLE session (
                id TEXT PRIMARY KEY,
                parent_id TEXT,
                directory TEXT,
                title TEXT,
                time_updated INTEGER,
                time_archived INTEGER
            );
            INSERT INTO session (id, parent_id, directory, title, time_updated, time_archived) VALUES
                ('ses_main_1', NULL, 'E:\\\\Sach\\\\Test\\\\GravityHub', 'Build multi-device view', 1796021698813, NULL),
                ('ses_child_1', 'ses_main_1', 'E:\\\\Sach\\\\Test\\\\GravityHub', 'Subagent thread', 1796021699999, NULL),
                ('ses_arch_1', NULL, 'E:\\\\Sach\\\\Test\\\\GravityHub', 'Archived chat', 1796021700000, 1796021700500);",
        )
        .unwrap();
        drop(conn);

        let items = scan_opencode_sqlite(&db_path, 10, "OpenCode #2");
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].id, "ses_main_1");
        assert_eq!(items[0].provider, ProviderKind::OpenCode);
        assert_eq!(items[0].title, "Build multi-device view");
        assert_eq!(items[0].account_label.as_deref(), Some("OpenCode #2"));
    }
}
