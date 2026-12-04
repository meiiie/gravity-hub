use std::path::{Path, PathBuf};

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use tokio::sync::mpsc;
use tracing::{debug, warn};

use crate::db::{VaultError, VaultRoots};

#[derive(Debug, Clone)]
pub enum VaultWatchEvent {
    SummariesChanged,
    TranscriptChanged { session_id: String, path: PathBuf },
}

pub struct VaultWatcherHandle {
    _watcher: RecommendedWatcher,
}

/// Starts an OS-native recursive file watcher (`ReadDirectoryChangesW` on Windows,
/// `inotify` on Linux, `FSEvents` on macOS) over Antigravity App & CLI data directories.
pub fn start_vault_watcher(
    roots: &VaultRoots,
    tx: mpsc::Sender<VaultWatchEvent>,
) -> Result<VaultWatcherHandle, VaultError> {
    let mut watcher = notify::recommended_watcher(move |res: Result<Event, notify::Error>| {
        let Ok(event) = res else {
            return;
        };
        if !matches!(
            event.kind,
            EventKind::Modify(_) | EventKind::Create(_) | EventKind::Any
        ) {
            return;
        }
        for path in event.paths {
            if let Some(watch_ev) = classify_path(&path) {
                let _ = tx.try_send(watch_ev);
            }
        }
    })?;

    for root in [&roots.app_root, &roots.cli_root] {
        if root.is_dir() {
            if let Err(err) = watcher.watch(root, RecursiveMode::NonRecursive) {
                warn!("vault watcher could not watch {}: {err}", root.display());
            }
            let brain = root.join("brain");
            if brain.is_dir() {
                if let Err(err) = watcher.watch(&brain, RecursiveMode::Recursive) {
                    warn!("vault watcher could not watch {}: {err}", brain.display());
                } else {
                    debug!("watching Antigravity brain directory: {}", brain.display());
                }
            }
        }
    }

    Ok(VaultWatcherHandle { _watcher: watcher })
}

fn classify_path(path: &Path) -> Option<VaultWatchEvent> {
    let file_name = path.file_name()?.to_string_lossy();
    if file_name.starts_with("conversation_summaries.db") {
        return Some(VaultWatchEvent::SummariesChanged);
    }
    if file_name == "transcript.jsonl" {
        let session_id = extract_session_id_from_transcript_path(path)?;
        return Some(VaultWatchEvent::TranscriptChanged {
            session_id,
            path: path.to_path_buf(),
        });
    }
    None
}

fn extract_session_id_from_transcript_path(path: &Path) -> Option<String> {
    // Expected: .../<root>/brain/<session_id>/.system_generated/logs/transcript.jsonl
    let logs = path.parent()?;
    if logs.file_name()?.to_string_lossy() != "logs" {
        return None;
    }
    let sys = logs.parent()?;
    if sys.file_name()?.to_string_lossy() != ".system_generated" {
        return None;
    }
    let session_dir = sys.parent()?;
    let id = session_dir.file_name()?.to_string_lossy().to_string();
    if id.is_empty() { None } else { Some(id) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_session_id_from_transcript_path() {
        let p = PathBuf::from("antigravity")
            .join("brain")
            .join("9a0dbdca-121c-4e27-b35c-edb62007df17")
            .join(".system_generated")
            .join("logs")
            .join("transcript.jsonl");
        assert_eq!(
            extract_session_id_from_transcript_path(&p).as_deref(),
            Some("9a0dbdca-121c-4e27-b35c-edb62007df17")
        );
    }
}
