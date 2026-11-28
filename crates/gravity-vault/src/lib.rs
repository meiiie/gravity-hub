pub mod db;
mod diff_stats;
pub mod registry;
pub mod transcript;
pub mod usage;
pub mod watcher;

use std::collections::HashMap;
use std::path::Path;

use gravity_protocol::{SessionOrigin, SessionSummary};

pub use db::{VaultError, VaultRoots, read_summaries_db};
pub use registry::{
    RegisteredProject, detect_user_display_name, discover_registered_projects,
    ensure_cli_project_dir, inspect_git_info, load_customizations, search_workspace_files,
};
pub use transcript::{
    BackgroundTaskDelta, BackgroundTaskTracker, TranscriptChunk, TranscriptParseStats,
    parse_transcript_from_offset,
};
pub use usage::collect_usage_summary;
pub use watcher::{VaultWatchEvent, VaultWatcherHandle, start_vault_watcher};

/// Scores session title quality so concise generated titles always beat placeholders
/// or raw prompt previews (`Read @[C:\...`, `Use edit_file...`) across App/CLI/ACP sync.
pub fn title_quality_score_str(title: &str, preview: &str) -> u8 {
    let t = title.trim();
    if t.is_empty() || t.starts_with("Session ") || t.starts_with("Conversation ") {
        return 0;
    }
    if t.contains("@[")
        || t.starts_with("Use edit_file")
        || (!preview.is_empty() && t == preview.trim())
    {
        return 1;
    }
    if t.len() <= 64 {
        return 3;
    }
    2
}

fn title_quality_score(s: &SessionSummary) -> u8 {
    title_quality_score_str(&s.title, &s.preview)
}

/// Loads and deduplicates all known Antigravity App and CLI sessions from disk,
/// preserving generated concise titles and exact App vs CLI provenance across both `SQLite` databases.
pub fn scan_all_sessions(roots: &VaultRoots) -> Result<Vec<SessionSummary>, VaultError> {
    let mut by_id: HashMap<String, SessionSummary> = HashMap::new();

    for (root, origin) in [
        (&roots.cli_root, SessionOrigin::AntigravityCli),
        (&roots.app_root, SessionOrigin::AntigravityApp),
    ] {
        let db_path = root.join("conversation_summaries.db");
        match read_summaries_db(&db_path, origin) {
            Ok(list) => {
                for mut incoming in list {
                    if let Some(existing) = by_id.get(&incoming.id) {
                        let merged_origin = if existing.origin == SessionOrigin::AntigravityCli
                            || incoming.origin == SessionOrigin::AntigravityCli
                        {
                            SessionOrigin::AntigravityCli
                        } else {
                            SessionOrigin::AntigravityApp
                        };
                        let keep_existing_title =
                            title_quality_score(existing) > title_quality_score(&incoming);
                        if existing.updated_at > incoming.updated_at {
                            let mut merged = existing.clone();
                            merged.origin = merged_origin;
                            if !keep_existing_title
                                && title_quality_score(&incoming) > title_quality_score(existing)
                            {
                                merged.title = incoming.title;
                            }
                            by_id.insert(merged.id.clone(), merged);
                            continue;
                        }
                        incoming.origin = merged_origin;
                        if keep_existing_title {
                            incoming.title.clone_from(&existing.title);
                        }
                    }
                    by_id.insert(incoming.id.clone(), incoming);
                }
            }
            Err(err) => {
                tracing::warn!("failed reading {}: {err}", db_path.display());
            }
        }
    }

    let mut sessions: Vec<SessionSummary> = by_id.into_values().collect();
    sessions.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(sessions)
}

pub fn load_session_transcript(
    roots: &VaultRoots,
    session_id: &str,
    from_offset: u64,
) -> Result<Option<TranscriptChunk>, VaultError> {
    let Some(path) = roots.transcript_path(session_id) else {
        return Ok(None);
    };
    parse_transcript_from_offset(&path, from_offset).map(Some)
}

pub fn read_transcript_file(path: &Path, from_offset: u64) -> Result<TranscriptChunk, VaultError> {
    parse_transcript_from_offset(path, from_offset)
}
