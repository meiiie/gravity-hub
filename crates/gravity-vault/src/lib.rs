pub mod db;
pub mod registry;
pub mod transcript;
pub mod watcher;

use std::collections::HashMap;
use std::path::Path;

use gravity_protocol::{SessionOrigin, SessionSummary};

pub use db::{VaultError, VaultRoots, read_summaries_db};
pub use registry::{
    RegisteredProject, detect_user_display_name, discover_registered_projects,
    ensure_cli_project_dir, inspect_git_info, load_customizations, search_workspace_files,
};
pub use transcript::{TranscriptChunk, TranscriptParseStats, parse_transcript_from_offset};
pub use watcher::{VaultWatchEvent, VaultWatcherHandle, start_vault_watcher};

/// Loads and deduplicates all known Antigravity App and CLI sessions from disk.
pub fn scan_all_sessions(roots: &VaultRoots) -> Result<Vec<SessionSummary>, VaultError> {
    let mut by_id: HashMap<String, SessionSummary> = HashMap::new();

    for (root, origin) in [
        (&roots.cli_root, SessionOrigin::AntigravityCli),
        (&roots.app_root, SessionOrigin::AntigravityApp),
    ] {
        let db_path = root.join("conversation_summaries.db");
        match read_summaries_db(&db_path, origin) {
            Ok(list) => {
                for s in list {
                    match by_id.get(&s.id) {
                        Some(existing) if existing.updated_at > s.updated_at => {}
                        _ => {
                            by_id.insert(s.id.clone(), s);
                        }
                    }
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
