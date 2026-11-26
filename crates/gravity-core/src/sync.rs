use std::path::PathBuf;
use std::sync::Arc;

use gravity_protocol::{HubEventPayload, RunStatus};
use gravity_vault::{VaultWatchEvent, read_transcript_file, scan_all_sessions, title_quality_score_str};
use tokio::sync::mpsc;
use tracing::{debug, info, warn};

use crate::HubRuntime;
use crate::config::{
    augment_config_options, compute_summaries_db_signature, is_placeholder_title,
    parse_transcript_model_against,
};

impl HubRuntime {
    pub async fn refresh_sessions_from_vault(&self) -> bool {
        let Some(ref roots) = self.vault_roots else {
            return false;
        };
        let roots_clone = roots.clone();
        let Ok(Ok(found)) =
            tokio::task::spawn_blocking(move || scan_all_sessions(&roots_clone)).await
        else {
            return false;
        };

        let mut any_changed = false;
        let mut status_events: Vec<(String, RunStatus, Option<String>, bool)> = Vec::new();
        {
            let live_map = self.live.read().await;
            let mut sessions = self.sessions.write().await;
            for mut incoming in found {
                if let Some(existing) = sessions.get(&incoming.id) {
                    incoming.is_live_attached = existing.is_live_attached;
                    if title_quality_score_str(&existing.title, &existing.preview)
                        > title_quality_score_str(&incoming.title, &incoming.preview)
                    {
                        incoming.title.clone_from(&existing.title);
                    }
                    // Only preserve Running/NeedsApproval when GravityHub itself has an active
                    // in-flight ACP turn; otherwise trust Antigravity's real DB idle/running state.
                    let hub_in_flight = live_map
                        .get(&incoming.id)
                        .is_some_and(|st| st.in_flight_acp_turn);
                    if hub_in_flight
                        && matches!(
                            existing.status,
                            RunStatus::Running | RunStatus::NeedsApproval
                        )
                    {
                        incoming.status = existing.status;
                    }
                    if incoming.model.is_none() {
                        incoming.model.clone_from(&existing.model);
                    }
                    if incoming.mode.is_none() {
                        incoming.mode.clone_from(&existing.mode);
                    }
                    if incoming.thought_level.is_none() {
                        incoming.thought_level.clone_from(&existing.thought_level);
                    }

                    let status_changed = existing.status != incoming.status;
                    let title_changed = existing.title != incoming.title;
                    let bg_changed = existing.has_background_tasks != incoming.has_background_tasks;
                    let ts_changed = existing.updated_at != incoming.updated_at;
                    if status_changed || title_changed || bg_changed || ts_changed {
                        any_changed = true;
                    }
                    if status_changed || title_changed {
                        let became_idle = existing.status != RunStatus::Idle
                            && incoming.status == RunStatus::Idle;
                        status_events.push((
                            incoming.id.clone(),
                            incoming.status,
                            title_changed.then(|| incoming.title.clone()),
                            became_idle,
                        ));
                    }
                } else {
                    any_changed = true;
                }
                sessions.insert(incoming.id.clone(), incoming);
            }
        }

        // Flush trailing transcript deltas right before announcing Running -> Idle
        // so the final assistant reply and diff stats arrive before the turn closes.
        for (sid, status, title, became_idle) in status_events {
            if became_idle
                && let Some(path) = self
                    .vault_roots
                    .as_ref()
                    .and_then(|r| r.transcript_path(&sid))
            {
                self.handle_transcript_delta(sid.clone(), path).await;
            }
            self.event_bus
                .emit(
                    Some(sid),
                    HubEventPayload::SessionStatusChanged { status, title },
                )
                .await;
        }

        any_changed
    }

    pub async fn sync_sessions_from_adapter(&self) {
        let Some(ref adapter) = self.adapter else {
            return;
        };
        match adapter.list_sessions().await {
            Ok(list) => {
                let mut sessions = self.sessions.write().await;
                for incoming in list {
                    match sessions.get_mut(&incoming.id) {
                        Some(existing) => {
                            if !is_placeholder_title(&incoming.title)
                                && (is_placeholder_title(&existing.title)
                                    || existing.title == existing.preview)
                            {
                                existing.title = incoming.title;
                            }
                            if existing.project_path.is_none() && incoming.project_path.is_some() {
                                existing.project_path = incoming.project_path;
                                existing.project_key = incoming.project_key;
                                existing.project_name = incoming.project_name;
                            }
                            if incoming.updated_at > existing.updated_at {
                                existing.updated_at = incoming.updated_at;
                            }
                        }
                        None => {
                            sessions.insert(incoming.id.clone(), incoming);
                        }
                    }
                }
                drop(sessions);
                let projects = self.list_projects().await;
                self.event_bus
                    .emit(None, HubEventPayload::SessionsUpdated { projects })
                    .await;
            }
            Err(err) => {
                warn!("adapter session/list failed: {err}");
            }
        }
    }

    /// Discovers the signed-in account's live model catalog (`configOptions` + `availableModels`)
    /// and subscription tier (`_meta.antigravity.tier`) dynamically from `agy acp` / `agy models`.
    pub async fn sync_account_catalog_from_adapter(&self) {
        let Some(ref adapter) = self.adapter else {
            return;
        };

        // Fast path (~300ms): read-only `session/resume` on the most recent resumable session
        // yields full `configOptions` (including Orchestrator), `availableModels`, and live tier
        // in a single multiplexed ACP round-trip without spawning an extra CLI process.
        let probe_target = {
            let sessions = self.sessions.read().await;
            sessions
                .values()
                .filter(|s| s.resumable)
                .max_by(|a, b| a.updated_at.cmp(&b.updated_at))
                .map(|s| {
                    let cwd = s
                        .project_path
                        .as_deref()
                        .map(PathBuf::from)
                        .filter(|p| p.is_dir())
                        .or_else(dirs::home_dir)
                        .unwrap_or_else(|| PathBuf::from("."));
                    (s.id.clone(), cwd)
                })
        };

        if let Some((sid, cwd)) = probe_target {
            match adapter.resume_session(&sid, &cwd).await {
                Ok(handle) => {
                    self.record_live_session_metadata(
                        &handle.config_options,
                        &handle.available_models,
                        handle.account_tier.as_ref(),
                    )
                    .await;
                    let default_mode = self.settings.read().await.default_mode.clone();
                    let mut live_map = self.live.write().await;
                    let state = live_map.entry(sid).or_default();
                    state.attached_in_acp = true;
                    state.config_options.clone_from(&handle.config_options);
                    if state.custom_mode.is_none() && !default_mode.trim().is_empty() {
                        state.custom_mode = Some(default_mode);
                    }
                    drop(live_map);
                    info!(
                        models = handle.available_models.len(),
                        tier = handle
                            .account_tier
                            .as_ref()
                            .map_or("unknown", |t| t.name.as_str()),
                        "synced live Antigravity account catalog via ACP"
                    );
                }
                Err(err) => {
                    warn!("catalog probe via session/resume failed: {err}");
                }
            }
        }

        // Fallback for brand-new accounts with zero sessions yet (or if ACP omitted availableModels):
        // query `agy models` directly so the model picker is still 100% live and account-scoped.
        let missing_models = self.available_models.read().await.is_empty();
        if missing_models {
            match adapter.fetch_available_models().await {
                Ok(models) if !models.is_empty() => {
                    info!(
                        models = models.len(),
                        "synced live Antigravity account models via `agy models`"
                    );
                    *self.available_models.write().await = models;
                }
                Ok(_) => {}
                Err(err) => {
                    warn!("`agy models` catalog fetch failed: {err}");
                }
            }
        }
    }

    pub(crate) async fn run_vault_watch_loop(
        self: Arc<Self>,
        mut rx: mpsc::Receiver<VaultWatchEvent>,
    ) {
        // Hybrid OS-watcher + 350 ms active-subscriber `stat()` safety net:
        // Windows `ReadDirectoryChangesW` occasionally delays modify events on open
        // append-only JSONL/WAL handles; checking `metadata().len()` on subscribed sessions
        // guarantees sub-350 ms live parity for Desktop prompts, images, and idle transitions.
        let mut summaries_dirty = false;
        let mut flush_timer = Box::pin(tokio::time::sleep(std::time::Duration::from_hours(1)));
        let mut stat_tick = tokio::time::interval(std::time::Duration::from_millis(350));
        stat_tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        let mut last_db_sig = self
            .vault_roots
            .as_ref()
            .map(compute_summaries_db_signature)
            .unwrap_or_default();

        loop {
            tokio::select! {
                maybe_ev = rx.recv() => {
                    let Some(ev) = maybe_ev else { break };
                    match ev {
                        VaultWatchEvent::SummariesChanged => {
                            if !summaries_dirty {
                                summaries_dirty = true;
                                flush_timer.as_mut().reset(
                                    tokio::time::Instant::now()
                                        + std::time::Duration::from_millis(60),
                                );
                            }
                        }
                        VaultWatchEvent::TranscriptChanged { session_id, path } => {
                            self.handle_transcript_delta(session_id, path).await;
                        }
                    }
                }
                () = &mut flush_timer, if summaries_dirty => {
                    summaries_dirty = false;
                    let _ = self.refresh_sessions_from_vault().await;
                    let projects = self.list_projects().await;
                    self.event_bus
                        .emit(None, HubEventPayload::SessionsUpdated { projects })
                        .await;
                }
                _ = stat_tick.tick() => {
                    let watched_ids: Vec<String> = {
                        let subs = self.active_subscribers.read().await;
                        subs.keys().cloned().collect()
                    };
                    if let Some(ref roots) = self.vault_roots {
                        for sid in watched_ids {
                            let Some(path) = roots.transcript_path(&sid) else {
                                continue;
                            };
                            let (offset, in_flight) = {
                                let live_map = self.live.read().await;
                                live_map
                                    .get(&sid)
                                    .map_or((0, false), |s| (s.transcript_offset, s.in_flight_acp_turn))
                            };
                            if in_flight {
                                continue;
                            }
                            let file_len = std::fs::metadata(&path).map_or(0, |m| m.len());
                            if file_len != offset {
                                self.handle_transcript_delta(sid, path).await;
                            }
                        }

                        let sig = compute_summaries_db_signature(roots);
                        if sig != last_db_sig {
                            last_db_sig = sig;
                            if self.refresh_sessions_from_vault().await {
                                let projects = self.list_projects().await;
                                self.event_bus
                                    .emit(None, HubEventPayload::SessionsUpdated { projects })
                                    .await;
                            }
                        }
                    }
                }
            }
        }
    }

    pub(crate) async fn handle_transcript_delta(&self, session_id: String, path: PathBuf) {
        let (offset, in_flight, loaded) = {
            let live_map = self.live.read().await;
            live_map.get(&session_id).map_or((0, false, false), |s| {
                (
                    s.transcript_offset,
                    s.in_flight_acp_turn,
                    s.disk_cache_loaded,
                )
            })
        };
        if in_flight && offset == 0 {
            return;
        }
        let path_clone = path.clone();
        let Ok(Ok(chunk)) =
            tokio::task::spawn_blocking(move || read_transcript_file(&path_clone, offset)).await
        else {
            return;
        };
        if chunk.items.is_empty() {
            return;
        }
        debug!(
            "tailed {} live item(s) from {}",
            chunk.items.len(),
            path.display()
        );
        let synced_options = {
            let default_mode = self.settings.read().await.default_mode.clone();
            let fallback_catalog = self.default_catalog_options(&default_mode).await;
            let mut live_map = self.live.write().await;
            let entry = live_map.entry(session_id.clone()).or_default();
            entry.transcript_offset = chunk.stats.next_offset;
            if loaded {
                entry.cached_disk_items.extend(chunk.items.iter().cloned());
            }
            let mut model_changed = false;
            if let Some(ref latest_model) = chunk.stats.latest_model
                && entry.cached_model.as_deref() != Some(latest_model.as_str())
            {
                entry.cached_model = Some(latest_model.clone());
                if !in_flight {
                    // Desktop just executed a turn with a different model/effort: sync live.
                    entry.user_set_model = false;
                    entry.user_set_thought_level = false;
                    model_changed = true;
                }
            }
            if model_changed {
                let eff_mode = entry
                    .custom_mode
                    .as_deref()
                    .or(Some(default_mode.as_str()));
                let base_opts = if entry.config_options.is_empty() {
                    &fallback_catalog
                } else {
                    &entry.config_options
                };
                let (pm, pt) = entry
                    .cached_model
                    .as_deref()
                    .map_or((None, None), |raw| {
                        parse_transcript_model_against(raw, base_opts)
                    });
                Some(augment_config_options(
                    base_opts,
                    eff_mode,
                    pm.as_deref(),
                    pt,
                ))
            } else {
                None
            }
        };
        if let Some(options) = synced_options {
            self.apply_selected_options_to_summary(&session_id, &options, false)
                .await;
            self.event_bus
                .emit(
                    Some(session_id.clone()),
                    HubEventPayload::ConfigOptionsUpdated { options },
                )
                .await;
        }
        if !in_flight {
            for item in chunk.items {
                self.event_bus
                    .emit(
                        Some(session_id.clone()),
                        HubEventPayload::TimelineAppended { item },
                    )
                    .await;
            }
        }
    }
}
