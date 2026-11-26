pub mod event_bus;
pub mod state_db;

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;

use chrono::Utc;
use gravity_adapter::{AdapterError, AdapterEvent, AgentAdapter};
use gravity_protocol::{
    ApprovalRequest, ConfigChoice, ConfigOption, CreateSessionRequest, CustomizationsResponse,
    HubEventPayload, HubHealthResponse, HubSettings, ProjectGroup, PromptImageAttachment,
    ProviderKind, RunStatus, SessionDetail, SessionOrigin, SessionSummary, SlashCommandInfo,
    TimelineItem, TimelineItemKind, WorkspaceFileEntry, WorkspaceGitInfo, normalize_workspace_path,
};
use gravity_vault::{
    VaultRoots, VaultWatchEvent, VaultWatcherHandle, detect_user_display_name,
    discover_registered_projects, ensure_cli_project_dir, inspect_git_info, load_customizations,
    read_transcript_file, scan_all_sessions, search_workspace_files, start_vault_watcher,
    title_quality_score_str,
};
use thiserror::Error;
use tokio::sync::{Mutex, RwLock, broadcast, mpsc};
use tracing::{debug, info, warn};

pub use event_bus::{EventBus, PublishedEvent};
pub use state_db::StateDb;

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("adapter unavailable: {0}")]
    AdapterUnavailable(String),
    #[error("adapter error: {0}")]
    Adapter(#[from] AdapterError),
    #[error("session not found: {0}")]
    SessionNotFound(String),
    #[error("invalid workspace path: {0}")]
    InvalidPath(String),
    #[error("database error: {0}")]
    Database(#[from] rusqlite::Error),
}

#[derive(Default)]
struct LiveSessionState {
    attached_in_acp: bool,
    in_flight_acp_turn: bool,
    custom_mode: Option<String>,
    user_set_thought_level: bool,
    config_options: Vec<ConfigOption>,
    slash_commands: Vec<SlashCommandInfo>,
    disk_cache_loaded: bool,
    cached_disk_items: Vec<TimelineItem>,
    cached_model: Option<String>,
    live_items: Vec<TimelineItem>,
    stream_text_buf: String,
    stream_thought_buf: String,
    transcript_offset: u64,
    next_step_index: u64,
}

pub struct HubRuntime {
    started_at: Instant,
    vault_roots: Option<VaultRoots>,
    adapter: Option<Arc<dyn AgentAdapter>>,
    state_db: Mutex<StateDb>,
    sessions: RwLock<HashMap<String, SessionSummary>>,
    live: RwLock<HashMap<String, LiveSessionState>>,
    active_subscribers: RwLock<HashMap<String, usize>>,
    pending_approvals: RwLock<HashMap<String, ApprovalRequest>>,
    event_bus: Arc<EventBus>,
    watcher: Mutex<Option<VaultWatcherHandle>>,
}

impl HubRuntime {
    pub async fn start(
        state_db_path: &Path,
        vault_roots: Option<VaultRoots>,
        adapter: Option<Arc<dyn AgentAdapter>>,
        adapter_rx: Option<mpsc::Receiver<AdapterEvent>>,
    ) -> Result<Arc<Self>, CoreError> {
        let state_db = StateDb::open(state_db_path)?;

        let runtime = Arc::new(Self {
            started_at: Instant::now(),
            vault_roots: vault_roots.clone(),
            adapter,
            state_db: Mutex::new(state_db),
            sessions: RwLock::new(HashMap::new()),
            live: RwLock::new(HashMap::new()),
            active_subscribers: RwLock::new(HashMap::new()),
            pending_approvals: RwLock::new(HashMap::new()),
            event_bus: Arc::new(EventBus::new()),
            watcher: Mutex::new(None),
        });

        // Initial instant cold-start catalog load from local Vault SQLite
        let _ = runtime.refresh_sessions_from_vault().await;

        // Wire adapter streaming event consumer
        if let Some(rx) = adapter_rx {
            let rt = Arc::clone(&runtime);
            tokio::spawn(async move {
                rt.run_adapter_event_loop(rx).await;
            });
        }

        // Start OS-native filesystem watcher for live Antigravity App updates
        if let Some(ref roots) = vault_roots {
            let (watch_tx, watch_rx) = mpsc::channel(256);
            match start_vault_watcher(roots, watch_tx) {
                Ok(handle) => {
                    *runtime.watcher.lock().await = Some(handle);
                    let rt = Arc::clone(&runtime);
                    tokio::spawn(async move {
                        rt.run_vault_watch_loop(watch_rx).await;
                    });
                    info!("vault OS watcher active");
                }
                Err(err) => {
                    warn!("could not start vault OS watcher: {err}");
                }
            }
        }

        // Background ACP `session/list` hydration (non-blocking startup)
        if runtime.adapter.is_some() {
            let rt = Arc::clone(&runtime);
            tokio::spawn(async move {
                rt.sync_sessions_from_adapter().await;
            });
        }

        Ok(runtime)
    }

    pub fn subscribe_events(&self) -> broadcast::Receiver<PublishedEvent> {
        self.event_bus.subscribe()
    }

    pub async fn replay_events(&self, session_id: &str, after_seq: u64) -> Vec<PublishedEvent> {
        self.event_bus.replay_since(session_id, after_seq).await
    }

    pub async fn register_subscriber(&self, session_id: &str) {
        let mut subs = self.active_subscribers.write().await;
        *subs.entry(session_id.to_string()).or_insert(0) += 1;
    }

    pub async fn unregister_subscriber(&self, session_id: &str) {
        let mut subs = self.active_subscribers.write().await;
        if let Some(count) = subs.get_mut(session_id) {
            if *count <= 1 {
                subs.remove(session_id);
            } else {
                *count -= 1;
            }
        }
    }

    pub fn resolve_session_media(&self, session_id: &str, filename: &str) -> Option<PathBuf> {
        self.vault_roots
            .as_ref()
            .and_then(|roots| roots.media_path(session_id, filename))
    }

    pub async fn shutdown(&self) {
        self.state_db.lock().await.optimize();
    }

    pub async fn health(&self) -> HubHealthResponse {
        let sessions = self.sessions.read().await;
        let active_sessions = sessions
            .values()
            .filter(|s| matches!(s.status, RunStatus::Running | RunStatus::NeedsApproval))
            .count();
        let total_sessions = sessions.len();
        drop(sessions);

        let (agy_available, agy_version) = match &self.adapter {
            Some(a) => (true, a.version().await),
            None => (false, None),
        };

        let settings = self.state_db.lock().await.get_settings();
        let hostname = settings
            .device_alias
            .filter(|s| !s.trim().is_empty())
            .or_else(|| std::env::var("COMPUTERNAME").ok())
            .or_else(|| std::env::var("HOSTNAME").ok())
            .unwrap_or_else(|| "gravity-host".to_string())
            .to_ascii_lowercase();
        let user_display_name = settings
            .greeting_name
            .filter(|s| !s.trim().is_empty())
            .or_else(detect_user_display_name);
        let cli_project_path = Some(ensure_cli_project_dir().to_string_lossy().to_string());

        HubHealthResponse {
            status: "ok".to_string(),
            version: env!("CARGO_PKG_VERSION").to_string(),
            hostname,
            agy_available,
            agy_version,
            active_sessions,
            total_sessions,
            uptime_secs: self.started_at.elapsed().as_secs(),
            user_display_name,
            cli_project_path,
        }
    }

    pub async fn get_settings(&self) -> HubSettings {
        self.state_db.lock().await.get_settings()
    }

    pub async fn update_settings(&self, settings: HubSettings) -> Result<HubSettings, CoreError> {
        self.state_db.lock().await.save_settings(&settings)?;
        Ok(settings)
    }

    pub async fn customizations(&self) -> CustomizationsResponse {
        let roots = self.vault_roots.clone();
        tokio::task::spawn_blocking(move || load_customizations(roots.as_ref()))
            .await
            .unwrap_or_default()
    }

    pub async fn workspace_files(
        &self,
        raw_cwd: &str,
        query: &str,
    ) -> Result<Vec<WorkspaceFileEntry>, CoreError> {
        let cwd = resolve_workspace_dir(raw_cwd)?;
        let q = query.to_string();
        tokio::task::spawn_blocking(move || search_workspace_files(&cwd, &q, 24))
            .await
            .map_err(|e| CoreError::InvalidPath(e.to_string()))
    }

    pub async fn workspace_git(&self, raw_cwd: &str) -> Result<WorkspaceGitInfo, CoreError> {
        let cwd = resolve_workspace_dir(raw_cwd)?;
        tokio::task::spawn_blocking(move || inspect_git_info(&cwd))
            .await
            .map_err(|e| CoreError::InvalidPath(e.to_string()))
    }

    pub async fn unpin_project(&self, project_key: &str) -> Result<(), CoreError> {
        self.state_db.lock().await.unpin_project(project_key)?;
        let projects = self.list_projects().await;
        self.event_bus
            .emit(None, HubEventPayload::SessionsUpdated { projects })
            .await;
        Ok(())
    }

    pub async fn list_projects(&self) -> Vec<ProjectGroup> {
        let sessions = self.sessions.read().await;
        let pinned = self
            .state_db
            .lock()
            .await
            .list_pinned_projects()
            .unwrap_or_default();
        let registered = tokio::task::spawn_blocking(discover_registered_projects)
            .await
            .unwrap_or_default();

        let mut grouped: BTreeMap<String, ProjectGroup> = BTreeMap::new();

        for reg in registered {
            grouped
                .entry(reg.group_key.clone())
                .or_insert_with(|| ProjectGroup {
                    key: reg.group_key,
                    name: reg.name,
                    path: reg.path,
                    active_count: 0,
                    session_count: 0,
                    sessions: Vec::new(),
                });
        }

        for (key, display_path, name) in pinned {
            grouped.entry(key.clone()).or_insert_with(|| ProjectGroup {
                key,
                name,
                path: Some(display_path),
                active_count: 0,
                session_count: 0,
                sessions: Vec::new(),
            });
        }

        for s in sessions.values() {
            let entry = grouped
                .entry(s.project_key.clone())
                .or_insert_with(|| ProjectGroup {
                    key: s.project_key.clone(),
                    name: s.project_name.clone(),
                    path: s.project_path.clone(),
                    active_count: 0,
                    session_count: 0,
                    sessions: Vec::new(),
                });
            if matches!(s.status, RunStatus::Running | RunStatus::NeedsApproval) {
                entry.active_count += 1;
            }
            entry.sessions.push(s.clone());
        }

        let mut list: Vec<ProjectGroup> = grouped
            .into_values()
            .map(|mut g| {
                g.sessions.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
                g.session_count = g.sessions.len();
                g
            })
            .collect();

        list.sort_by(|a, b| {
            let a_app_ts = a
                .sessions
                .iter()
                .find(|s| s.origin != SessionOrigin::AntigravityCli)
                .map_or("", |s| s.updated_at.as_str());
            let b_app_ts = b
                .sessions
                .iter()
                .find(|s| s.origin != SessionOrigin::AntigravityCli)
                .map_or("", |s| s.updated_at.as_str());
            let a_any_ts = a.sessions.first().map_or("", |s| s.updated_at.as_str());
            let b_any_ts = b.sessions.first().map_or("", |s| s.updated_at.as_str());
            let a_has_app = !a_app_ts.is_empty();
            let b_has_app = !b_app_ts.is_empty();
            b_has_app
                .cmp(&a_has_app)
                .then_with(|| b.active_count.cmp(&a.active_count))
                .then_with(|| b_app_ts.cmp(a_app_ts))
                .then_with(|| b_any_ts.cmp(a_any_ts))
                .then_with(|| a.name.cmp(&b.name))
        });

        list
    }

    pub async fn pin_project(&self, raw_path: &str) -> Result<ProjectGroup, CoreError> {
        let norm = normalize_workspace_path(raw_path)
            .ok_or_else(|| CoreError::InvalidPath(raw_path.to_string()))?;
        let p = Path::new(&norm.display_path);
        if !p.is_dir() {
            return Err(CoreError::InvalidPath(format!(
                "directory does not exist: {}",
                norm.display_path
            )));
        }
        self.state_db.lock().await.pin_project(
            &norm.group_key,
            &norm.display_path,
            &norm.project_name,
        )?;
        let projects = self.list_projects().await;
        self.event_bus
            .emit(
                None,
                HubEventPayload::SessionsUpdated {
                    projects: projects.clone(),
                },
            )
            .await;
        projects
            .into_iter()
            .find(|g| g.key == norm.group_key)
            .ok_or_else(|| CoreError::InvalidPath(norm.display_path))
    }

    pub async fn get_session_detail(&self, session_id: &str) -> Result<SessionDetail, CoreError> {
        let mut summary = self
            .sessions
            .read()
            .await
            .get(session_id)
            .cloned()
            .ok_or_else(|| CoreError::SessionNotFound(session_id.to_string()))?;

        // Incremental O(1) disk transcript cache: if file length matches cached byte offset,
        // return cached items directly with zero disk I/O and zero JSON parsing.
        let transcript_path = self
            .vault_roots
            .as_ref()
            .and_then(|roots| roots.transcript_path(session_id));

        if let Some(path) = transcript_path {
            let (already_loaded, cached_offset) = {
                let live_map = self.live.read().await;
                live_map
                    .get(session_id)
                    .map_or((false, 0), |e| (e.disk_cache_loaded, e.transcript_offset))
            };

            let file_len = std::fs::metadata(&path).map_or(0, |m| m.len());
            if !already_loaded || file_len != cached_offset {
                let read_offset = if already_loaded && file_len > cached_offset {
                    cached_offset
                } else {
                    0
                };
                let path_clone = path.clone();
                if let Ok(Ok(chunk)) = tokio::task::spawn_blocking(move || {
                    read_transcript_file(&path_clone, read_offset)
                })
                .await
                {
                    let mut live_map = self.live.write().await;
                    let entry = live_map.entry(session_id.to_string()).or_default();
                    if read_offset == 0 {
                        entry.cached_disk_items = chunk.items;
                    } else {
                        entry.cached_disk_items.extend(chunk.items);
                    }
                    entry.transcript_offset = chunk.stats.next_offset;
                    entry.disk_cache_loaded = true;
                    if chunk.stats.latest_model.is_some() {
                        entry.cached_model = chunk.stats.latest_model;
                    }
                }
            }
        }

        let default_mode = self.state_db.lock().await.get_settings().default_mode;
        let (items, config_options, slash_commands) = {
            let mut live_map = self.live.write().await;
            let entry = live_map.entry(session_id.to_string()).or_default();
            if summary.model.is_none() && entry.cached_model.is_some() {
                summary.model.clone_from(&entry.cached_model);
            }
            let mut items = entry.cached_disk_items.clone();
            entry.next_step_index = items.last().map_or(0, |i| i.step_index + 1);
            if items.is_empty() && !entry.live_items.is_empty() {
                items.clone_from(&entry.live_items);
            } else if !entry.live_items.is_empty() {
                let disk_max = items.last().map_or(0, |i| i.step_index);
                for li in &entry.live_items {
                    if li.step_index > disk_max {
                        items.push(li.clone());
                    }
                }
            }
            let eff_mode = entry
                .custom_mode
                .as_deref()
                .or(Some(default_mode.as_str()));
            let inferred_tl = if entry.user_set_thought_level {
                None
            } else {
                entry.cached_model.as_deref().and_then(infer_thought_level_from_model)
            };
            let opts = augment_config_options(&entry.config_options, eff_mode, inferred_tl);
            (items, opts, entry.slash_commands.clone())
        };

        let pending_approvals: Vec<ApprovalRequest> = self
            .pending_approvals
            .read()
            .await
            .values()
            .filter(|a| a.session_id == session_id)
            .cloned()
            .collect();

        Ok(SessionDetail {
            summary,
            items,
            config_options,
            slash_commands,
            pending_approvals,
            latest_seq: self.event_bus.latest_seq(),
        })
    }

    pub async fn create_session(
        self: &Arc<Self>,
        req: CreateSessionRequest,
    ) -> Result<SessionSummary, CoreError> {
        let adapter = self
            .adapter
            .as_ref()
            .ok_or_else(|| CoreError::AdapterUnavailable("agy CLI not found".into()))?;

        let (cwd_path, norm) = resolve_session_workspace(&req.cwd)?;
        let handle = adapter.create_session(&cwd_path).await?;
        let now = Utc::now().to_rfc3339();
        let default_mode = self.state_db.lock().await.get_settings().default_mode;
        let requested_mode = req.mode.as_deref().unwrap_or(default_mode.as_str());

        let (model, mode, thought_level) = extract_selected_options(&handle.config_options);

        let mut summary = SessionSummary {
            id: handle.session_id.clone(),
            provider: ProviderKind::Antigravity,
            origin: SessionOrigin::AntigravityAcp,
            title: "New Conversation".to_string(),
            preview: req.initial_prompt.clone().unwrap_or_default(),
            project_path: Some(norm.display_path.clone()),
            project_key: norm.group_key.clone(),
            project_name: norm.project_name.clone(),
            status: RunStatus::Idle,
            step_count: 0,
            updated_at: now,
            model,
            mode,
            thought_level,
            context_used: Some(0),
            context_limit: Some(1_048_576),
            resumable: true,
            is_live_attached: true,
            has_background_tasks: false,
        };

        self.sessions
            .write()
            .await
            .insert(summary.id.clone(), summary.clone());

        {
            let mut live_map = self.live.write().await;
            let state = live_map.entry(summary.id.clone()).or_default();
            state.attached_in_acp = true;
            state.config_options.clone_from(&handle.config_options);
        }

        // Apply requested model / thought_level / mode right away so new chats match
        // whatever the operator selected in the Double-Deck Composer.
        if let Some(ref m) = req.model
            && !m.trim().is_empty()
        {
            let _ = self.set_config_option(&summary.id, "model", m).await;
        }
        if let Some(ref tl) = req.thought_level
            && !tl.trim().is_empty()
        {
            let _ = self
                .set_config_option(&summary.id, "thought_level", tl)
                .await;
        }
        if !requested_mode.trim().is_empty() {
            let _ = self
                .set_config_option(&summary.id, "mode", requested_mode)
                .await;
        }

        if let Some(updated) = self.sessions.read().await.get(&summary.id).cloned() {
            summary = updated;
        }

        let _ = self.state_db.lock().await.pin_project(
            &norm.group_key,
            &norm.display_path,
            &norm.project_name,
        );

        let projects = self.list_projects().await;
        self.event_bus
            .emit(None, HubEventPayload::SessionsUpdated { projects })
            .await;

        let has_prompt = req
            .initial_prompt
            .as_deref()
            .is_some_and(|p| !p.trim().is_empty());
        if has_prompt || !req.images.is_empty() {
            let prompt_text = req.initial_prompt.unwrap_or_default();
            self.send_prompt(&summary.id, prompt_text, req.images)
                .await?;
        }

        Ok(summary)
    }

    pub async fn ensure_attached(&self, session_id: &str) -> Result<Vec<ConfigOption>, CoreError> {
        let default_mode = self.state_db.lock().await.get_settings().default_mode;
        {
            let live_map = self.live.read().await;
            if let Some(state) = live_map.get(session_id)
                && state.attached_in_acp
            {
                let eff_mode = state
                    .custom_mode
                    .as_deref()
                    .or(Some(default_mode.as_str()));
                let inferred_tl = if state.user_set_thought_level {
                    None
                } else {
                    state
                        .cached_model
                        .as_deref()
                        .and_then(infer_thought_level_from_model)
                };
                return Ok(augment_config_options(
                    &state.config_options,
                    eff_mode,
                    inferred_tl,
                ));
            }
        }

        let adapter = self
            .adapter
            .as_ref()
            .ok_or_else(|| CoreError::AdapterUnavailable("agy CLI not found".into()))?;

        let cwd_path = {
            let sessions = self.sessions.read().await;
            let summary = sessions
                .get(session_id)
                .ok_or_else(|| CoreError::SessionNotFound(session_id.to_string()))?;
            summary
                .project_path
                .as_deref()
                .map(PathBuf::from)
                .filter(|p| p.is_dir())
                .or_else(dirs::home_dir)
                .unwrap_or_else(|| PathBuf::from("."))
        };

        let handle = adapter.resume_session(session_id, &cwd_path).await?;
        let (custom_mode, inferred_tl) = {
            let mut live_map = self.live.write().await;
            let state = live_map.entry(session_id.to_string()).or_default();
            state.attached_in_acp = true;
            state.config_options.clone_from(&handle.config_options);
            if state.custom_mode.is_none() && !default_mode.trim().is_empty() {
                state.custom_mode = Some(default_mode.clone());
            }
            let tl = if state.user_set_thought_level {
                None
            } else {
                state
                    .cached_model
                    .as_deref()
                    .and_then(infer_thought_level_from_model)
            };
            (state.custom_mode.clone(), tl)
        };

        let augmented = augment_config_options(
            &handle.config_options,
            custom_mode.as_deref(),
            inferred_tl,
        );
        let (model, mode, thought_level) = extract_selected_options(&augmented);

        {
            let mut sessions = self.sessions.write().await;
            if let Some(s) = sessions.get_mut(session_id) {
                s.is_live_attached = true;
                if model.is_some() {
                    s.model = model;
                }
                if mode.is_some() {
                    s.mode = mode;
                }
                if thought_level.is_some() {
                    s.thought_level = thought_level;
                }
            }
        }

        self.event_bus
            .emit(
                Some(session_id.to_string()),
                HubEventPayload::ConfigOptionsUpdated {
                    options: augmented.clone(),
                },
            )
            .await;

        Ok(augmented)
    }

    pub async fn send_prompt(
        self: &Arc<Self>,
        session_id: &str,
        text: String,
        images: Vec<PromptImageAttachment>,
    ) -> Result<(), CoreError> {
        self.ensure_attached(session_id).await?;
        let adapter = Arc::clone(
            self.adapter
                .as_ref()
                .ok_or_else(|| CoreError::AdapterUnavailable("agy CLI not found".into()))?,
        );

        let user_item = {
            let mut live_map = self.live.write().await;
            let state = live_map.entry(session_id.to_string()).or_default();
            state.in_flight_acp_turn = true;
            let step = state.next_step_index;
            state.next_step_index += 1;
            state.stream_text_buf.clear();
            state.stream_thought_buf.clear();
            let image_urls: Vec<String> = images
                .iter()
                .map(|img| format!("data:{};base64,{}", img.mime_type, img.data_base64))
                .collect();
            let item = TimelineItem {
                id: format!("live-{step}-user"),
                step_index: step,
                timestamp: Utc::now().to_rfc3339(),
                payload: TimelineItemKind::UserMessage {
                    text: text.clone(),
                    images: image_urls,
                },
            };
            state.live_items.push(item.clone());
            item
        };

        {
            let mut sessions = self.sessions.write().await;
            if let Some(s) = sessions.get_mut(session_id) {
                s.status = RunStatus::Running;
                s.updated_at = Utc::now().to_rfc3339();
                s.preview = text.chars().take(140).collect();
            }
        }

        self.event_bus
            .emit(
                Some(session_id.to_string()),
                HubEventPayload::TimelineAppended { item: user_item },
            )
            .await;
        self.event_bus
            .emit(
                Some(session_id.to_string()),
                HubEventPayload::SessionStatusChanged {
                    status: RunStatus::Running,
                    title: None,
                },
            )
            .await;

        let rt = Arc::clone(self);
        let sid = session_id.to_string();
        tokio::spawn(async move {
            let result = adapter.send_prompt(&sid, &text, &images).await;
            match result {
                Ok((stop_reason, usage)) => {
                    let final_items = {
                        let mut live_map = rt.live.write().await;
                        let state = live_map.entry(sid.clone()).or_default();
                        state.in_flight_acp_turn = false;
                        let mut produced = Vec::new();
                        if !state.stream_thought_buf.trim().is_empty() {
                            let step = state.next_step_index;
                            state.next_step_index += 1;
                            let item = TimelineItem {
                                id: format!("live-{step}-think"),
                                step_index: step,
                                timestamp: Utc::now().to_rfc3339(),
                                payload: TimelineItemKind::Thinking {
                                    text: std::mem::take(&mut state.stream_thought_buf),
                                },
                            };
                            state.live_items.push(item.clone());
                            produced.push(item);
                        }
                        if !state.stream_text_buf.trim().is_empty() {
                            let step = state.next_step_index;
                            state.next_step_index += 1;
                            let model = rt
                                .sessions
                                .read()
                                .await
                                .get(&sid)
                                .and_then(|s| s.model.clone());
                            let item = TimelineItem {
                                id: format!("live-{step}-asst"),
                                step_index: step,
                                timestamp: Utc::now().to_rfc3339(),
                                payload: TimelineItemKind::AssistantMessage {
                                    text: std::mem::take(&mut state.stream_text_buf),
                                    model,
                                    usage: usage.clone(),
                                },
                            };
                            state.live_items.push(item.clone());
                            produced.push(item);
                        }
                        produced
                    };

                    for item in final_items {
                        rt.event_bus
                            .emit(
                                Some(sid.clone()),
                                HubEventPayload::TimelineAppended { item },
                            )
                            .await;
                    }

                    {
                        let mut sessions = rt.sessions.write().await;
                        if let Some(s) = sessions.get_mut(&sid) {
                            s.status = RunStatus::Idle;
                            s.updated_at = Utc::now().to_rfc3339();
                        }
                    }

                    rt.event_bus
                        .emit(
                            Some(sid.clone()),
                            HubEventPayload::TurnFinished { stop_reason, usage },
                        )
                        .await;
                    rt.event_bus
                        .emit(
                            Some(sid.clone()),
                            HubEventPayload::SessionStatusChanged {
                                status: RunStatus::Idle,
                                title: None,
                            },
                        )
                        .await;
                }
                Err(err) => {
                    warn!("prompt failed for {sid}: {err}");
                    {
                        let mut live_map = rt.live.write().await;
                        if let Some(state) = live_map.get_mut(&sid) {
                            state.in_flight_acp_turn = false;
                        }
                    }
                    {
                        let mut sessions = rt.sessions.write().await;
                        if let Some(s) = sessions.get_mut(&sid) {
                            s.status = RunStatus::Error;
                        }
                    }
                    rt.event_bus
                        .emit(
                            Some(sid.clone()),
                            HubEventPayload::Error {
                                message: err.to_string(),
                            },
                        )
                        .await;
                    rt.event_bus
                        .emit(
                            Some(sid.clone()),
                            HubEventPayload::SessionStatusChanged {
                                status: RunStatus::Error,
                                title: None,
                            },
                        )
                        .await;
                }
            }
        });

        Ok(())
    }

    pub async fn cancel_turn(&self, session_id: &str) -> Result<(), CoreError> {
        let adapter = self
            .adapter
            .as_ref()
            .ok_or_else(|| CoreError::AdapterUnavailable("agy CLI not found".into()))?;
        adapter.cancel_turn(session_id).await?;
        {
            let mut sessions = self.sessions.write().await;
            if let Some(s) = sessions.get_mut(session_id) {
                s.status = RunStatus::Cancelling;
            }
        }
        self.event_bus
            .emit(
                Some(session_id.to_string()),
                HubEventPayload::SessionStatusChanged {
                    status: RunStatus::Cancelling,
                    title: None,
                },
            )
            .await;
        Ok(())
    }

    pub async fn set_config_option(
        &self,
        session_id: &str,
        config_id: &str,
        value: &str,
    ) -> Result<Vec<ConfigOption>, CoreError> {
        self.ensure_attached(session_id).await?;
        let adapter = self
            .adapter
            .as_ref()
            .ok_or_else(|| CoreError::AdapterUnavailable("agy CLI not found".into()))?;

        // Turbo mode pairs ACP's native `auto` mode with GravityHub's auto-approval policy;
        // Request Review maps cleanly to ACP's strict `default` mode.
        let custom_mode_choice = if config_id == "mode" {
            match value {
                "turbo" => Some(("auto", Some("turbo".to_string()))),
                "request-review" => Some(("default", Some("request-review".to_string()))),
                other => Some((other, None)),
            }
        } else {
            None
        };
        let acp_value = custom_mode_choice
            .as_ref()
            .map_or(value, |(mapped, _)| *mapped);

        let options = adapter
            .set_config_option(session_id, config_id, acp_value)
            .await?;

        let (custom_mode, inferred_tl) = {
            let mut live_map = self.live.write().await;
            let state = live_map.entry(session_id.to_string()).or_default();
            if let Some((_, cm)) = custom_mode_choice {
                state.custom_mode = cm;
            }
            if config_id == "thought_level" {
                state.user_set_thought_level = true;
            }
            state.config_options.clone_from(&options);
            let tl = if state.user_set_thought_level {
                None
            } else {
                state
                    .cached_model
                    .as_deref()
                    .and_then(infer_thought_level_from_model)
            };
            (state.custom_mode.clone(), tl)
        };

        let augmented = augment_config_options(&options, custom_mode.as_deref(), inferred_tl);
        let (model, mode, thought_level) = extract_selected_options(&augmented);
        {
            let mut sessions = self.sessions.write().await;
            if let Some(s) = sessions.get_mut(session_id) {
                if model.is_some() {
                    s.model = model;
                }
                if mode.is_some() {
                    s.mode = mode;
                }
                if thought_level.is_some() {
                    s.thought_level = thought_level;
                }
            }
        }
        self.event_bus
            .emit(
                Some(session_id.to_string()),
                HubEventPayload::ConfigOptionsUpdated {
                    options: augmented.clone(),
                },
            )
            .await;
        Ok(augmented)
    }

    pub async fn respond_approval(
        &self,
        request_id: &str,
        option_id: Option<&str>,
        cancelled: bool,
    ) -> Result<(), CoreError> {
        let adapter = self
            .adapter
            .as_ref()
            .ok_or_else(|| CoreError::AdapterUnavailable("agy CLI not found".into()))?;
        let approval = self.pending_approvals.write().await.remove(request_id);
        adapter
            .respond_approval(request_id, option_id, cancelled)
            .await?;
        if let Some(req) = approval {
            {
                let mut sessions = self.sessions.write().await;
                if let Some(s) = sessions.get_mut(&req.session_id) {
                    s.status = RunStatus::Running;
                }
            }
            self.event_bus
                .emit(
                    Some(req.session_id.clone()),
                    HubEventPayload::ApprovalResolved {
                        request_id: request_id.to_string(),
                        selected_option_id: option_id.map(ToString::to_string),
                        cancelled,
                    },
                )
                .await;
            self.event_bus
                .emit(
                    Some(req.session_id),
                    HubEventPayload::SessionStatusChanged {
                        status: RunStatus::Running,
                        title: None,
                    },
                )
                .await;
        }
        Ok(())
    }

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
                let mut became_idle = false;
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
                        became_idle = existing.status != RunStatus::Idle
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
                let _ = became_idle;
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

    async fn run_adapter_event_loop(self: Arc<Self>, mut rx: mpsc::Receiver<AdapterEvent>) {
        while let Some(ev) = rx.recv().await {
            match ev {
                AdapterEvent::AssistantDelta {
                    session_id,
                    text,
                    is_thought,
                } => {
                    {
                        let mut live_map = self.live.write().await;
                        let state = live_map.entry(session_id.clone()).or_default();
                        if is_thought {
                            state.stream_thought_buf.push_str(&text);
                        } else {
                            state.stream_text_buf.push_str(&text);
                        }
                    }
                    self.event_bus
                        .emit(
                            Some(session_id),
                            HubEventPayload::AssistantDelta { text, is_thought },
                        )
                        .await;
                }
                AdapterEvent::ToolCallUpdated { session_id, tool } => {
                    self.event_bus
                        .emit(Some(session_id), HubEventPayload::ToolCallUpdated { tool })
                        .await;
                }
                AdapterEvent::UsageUpdated {
                    session_id,
                    used,
                    limit,
                } => {
                    {
                        let mut sessions = self.sessions.write().await;
                        if let Some(s) = sessions.get_mut(&session_id) {
                            s.context_used = Some(used);
                            s.context_limit = Some(limit);
                        }
                    }
                    self.event_bus
                        .emit(
                            Some(session_id),
                            HubEventPayload::UsageUpdated { used, limit },
                        )
                        .await;
                }
                AdapterEvent::TitleUpdated { session_id, title } => {
                    let (current_status, accepted_title) = {
                        let mut sessions = self.sessions.write().await;
                        if let Some(s) = sessions.get_mut(&session_id) {
                            let cur_score = title_quality_score_str(&s.title, &s.preview);
                            let new_score = title_quality_score_str(&title, &s.preview);
                            if new_score >= cur_score {
                                s.title.clone_from(&title);
                                (s.status, Some(title))
                            } else {
                                (s.status, None)
                            }
                        } else {
                            (RunStatus::Idle, None)
                        }
                    };
                    if let Some(accepted) = accepted_title {
                        self.event_bus
                            .emit(
                                Some(session_id),
                                HubEventPayload::SessionStatusChanged {
                                    status: current_status,
                                    title: Some(accepted),
                                },
                            )
                            .await;
                        let projects = self.list_projects().await;
                        self.event_bus
                            .emit(None, HubEventPayload::SessionsUpdated { projects })
                            .await;
                    }
                }
                AdapterEvent::SlashCommandsUpdated {
                    session_id,
                    commands,
                } => {
                    {
                        let mut live_map = self.live.write().await;
                        live_map
                            .entry(session_id.clone())
                            .or_default()
                            .slash_commands
                            .clone_from(&commands);
                    }
                    self.event_bus
                        .emit(
                            Some(session_id),
                            HubEventPayload::SlashCommandsUpdated { commands },
                        )
                        .await;
                }
                AdapterEvent::ConfigOptionsUpdated {
                    session_id,
                    options,
                } => {
                    let (custom_mode, inferred_tl) = {
                        let mut live_map = self.live.write().await;
                        let entry = live_map.entry(session_id.clone()).or_default();
                        entry.config_options.clone_from(&options);
                        let tl = if entry.user_set_thought_level {
                            None
                        } else {
                            entry
                                .cached_model
                                .as_deref()
                                .and_then(infer_thought_level_from_model)
                        };
                        (entry.custom_mode.clone(), tl)
                    };
                    let augmented =
                        augment_config_options(&options, custom_mode.as_deref(), inferred_tl);
                    let (model, mode, thought_level) = extract_selected_options(&augmented);
                    {
                        let mut sessions = self.sessions.write().await;
                        if let Some(s) = sessions.get_mut(&session_id) {
                            if model.is_some() {
                                s.model = model;
                            }
                            if mode.is_some() {
                                s.mode = mode;
                            }
                            if thought_level.is_some() {
                                s.thought_level = thought_level;
                            }
                        }
                    }
                    self.event_bus
                        .emit(
                            Some(session_id),
                            HubEventPayload::ConfigOptionsUpdated { options: augmented },
                        )
                        .await;
                }
                AdapterEvent::ApprovalRequested(approval) => {
                    let sid = approval.session_id.clone();
                    let auto_approve = !approval.is_question
                        && self
                            .live
                            .read()
                            .await
                            .get(&sid)
                            .is_some_and(|s| s.custom_mode.as_deref() == Some("turbo"));

                    if auto_approve
                        && let Some(ref adapter) = self.adapter
                        && let Some(opt) = select_turbo_allow_option(&approval)
                    {
                        debug!(
                            "turbo auto-approving request {} with option {}",
                            approval.request_id, opt.option_id
                        );
                        if adapter
                            .respond_approval(&approval.request_id, Some(&opt.option_id), false)
                            .await
                            .is_ok()
                        {
                            continue;
                        }
                    }

                    self.pending_approvals
                        .write()
                        .await
                        .insert(approval.request_id.clone(), approval.clone());
                    {
                        let mut sessions = self.sessions.write().await;
                        if let Some(s) = sessions.get_mut(&sid) {
                            s.status = RunStatus::NeedsApproval;
                        }
                    }
                    self.event_bus
                        .emit(
                            Some(sid.clone()),
                            HubEventPayload::ApprovalRequested { approval },
                        )
                        .await;
                    self.event_bus
                        .emit(
                            Some(sid),
                            HubEventPayload::SessionStatusChanged {
                                status: RunStatus::NeedsApproval,
                                title: None,
                            },
                        )
                        .await;
                }
            }
        }
    }

    async fn run_vault_watch_loop(self: Arc<Self>, mut rx: mpsc::Receiver<VaultWatchEvent>) {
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
                    // 1. Check actively viewed WebSocket sessions for new appended transcript bytes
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

                        // 2. Check SQLite DB + WAL file signatures for fast Desktop status transitions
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

    async fn handle_transcript_delta(&self, session_id: String, path: PathBuf) {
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
        {
            let mut live_map = self.live.write().await;
            let entry = live_map.entry(session_id.clone()).or_default();
            entry.transcript_offset = chunk.stats.next_offset;
            if loaded {
                entry.cached_disk_items.extend(chunk.items.iter().cloned());
            }
            if chunk.stats.latest_model.is_some() {
                entry.cached_model = chunk.stats.latest_model;
            }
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

fn compute_summaries_db_signature(roots: &VaultRoots) -> [(u64, u128); 4] {
    let paths = [
        roots.app_root.join("conversation_summaries.db"),
        roots.app_root.join("conversation_summaries.db-wal"),
        roots.cli_root.join("conversation_summaries.db"),
        roots.cli_root.join("conversation_summaries.db-wal"),
    ];
    let mut sig = [(0u64, 0u128); 4];
    for (slot, p) in sig.iter_mut().zip(paths.iter()) {
        if let Ok(meta) = std::fs::metadata(p) {
            let mtime = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map_or(0, |d| d.as_nanos());
            *slot = (meta.len(), mtime);
        }
    }
    sig
}

fn is_placeholder_title(title: &str) -> bool {
    let t = title.trim();
    t.is_empty() || t.starts_with("Session ") || t.starts_with("Conversation ")
}

fn resolve_workspace_dir(raw_cwd: &str) -> Result<PathBuf, CoreError> {
    let trimmed = raw_cwd.trim();
    if trimmed.is_empty() || trimmed == "default-cli-project" {
        return Ok(ensure_cli_project_dir());
    }
    let norm = normalize_workspace_path(trimmed)
        .ok_or_else(|| CoreError::InvalidPath(raw_cwd.to_string()))?;
    let p = PathBuf::from(&norm.display_path);
    if !p.is_dir() {
        return Err(CoreError::InvalidPath(format!(
            "directory does not exist: {}",
            norm.display_path
        )));
    }
    Ok(p)
}

fn resolve_session_workspace(
    raw_cwd: &str,
) -> Result<(PathBuf, gravity_protocol::NormalizedWorkspace), CoreError> {
    let trimmed = raw_cwd.trim();
    if trimmed.is_empty() || trimmed == "default-cli-project" {
        let dir = ensure_cli_project_dir();
        let mut norm = normalize_workspace_path(&dir.to_string_lossy())
            .ok_or_else(|| CoreError::InvalidPath(dir.to_string_lossy().to_string()))?;
        norm.project_name = "CLI Project".to_string();
        return Ok((dir, norm));
    }
    let cli_dir = ensure_cli_project_dir();
    let cli_norm = normalize_workspace_path(&cli_dir.to_string_lossy());
    let mut norm = normalize_workspace_path(trimmed)
        .ok_or_else(|| CoreError::InvalidPath(raw_cwd.to_string()))?;
    if cli_norm
        .as_ref()
        .is_some_and(|cn| cn.group_key == norm.group_key)
    {
        norm.project_name = "CLI Project".to_string();
    }
    let cwd_path = PathBuf::from(&norm.display_path);
    if !cwd_path.is_dir() {
        return Err(CoreError::InvalidPath(format!(
            "directory does not exist: {}",
            norm.display_path
        )));
    }
    Ok((cwd_path, norm))
}

fn infer_thought_level_from_model(model: &str) -> Option<&'static str> {
    let lower = model.trim().to_ascii_lowercase();
    if lower.ends_with("-xhigh") || lower.contains("extra-high") || lower.contains("extra_high") {
        Some("xhigh")
    } else if lower.ends_with("-high") {
        Some("high")
    } else if lower.ends_with("-medium") {
        Some("medium")
    } else if lower.ends_with("-low") {
        Some("low")
    } else {
        None
    }
}

fn augment_config_options(
    options: &[ConfigOption],
    custom_mode: Option<&str>,
    inferred_thought_level: Option<&str>,
) -> Vec<ConfigOption> {
    options
        .iter()
        .map(|opt| {
            if opt.id == "thought_level" {
                let mut cloned = opt.clone();
                for c in &mut cloned.options {
                    if c.value == "xhigh" && c.name.eq_ignore_ascii_case("extra") {
                        c.name = "Extra High".to_string();
                    }
                }
                if let Some(tl) = inferred_thought_level
                    && cloned.options.iter().any(|c| c.value == tl)
                {
                    cloned.current_value = tl.to_string();
                }
                return cloned;
            }
            if opt.id != "mode" {
                return opt.clone();
            }
            let mut cloned = opt.clone();
            if !cloned.options.iter().any(|c| c.value == "request-review") {
                cloned.options.insert(
                    0,
                    ConfigChoice {
                        value: "request-review".to_string(),
                        name: "Request Review".to_string(),
                        description: Some("Every command requires approval.".to_string()),
                    },
                );
            }
            if !cloned.options.iter().any(|c| c.value == "turbo") {
                cloned.options.push(ConfigChoice {
                    value: "turbo".to_string(),
                    name: "Turbo".to_string(),
                    description: Some("Run all commands without restrictions.".to_string()),
                });
            }
            if let Some(cm) = custom_mode {
                cloned.current_value = cm.to_string();
            }
            cloned
        })
        .collect()
}

fn select_turbo_allow_option(
    approval: &ApprovalRequest,
) -> Option<&gravity_protocol::ApprovalOption> {
    approval
        .options
        .iter()
        .find(|o| {
            o.kind
                .as_deref()
                .is_some_and(|k| k.contains("allow_always") || k.contains("allow_once"))
        })
        .or_else(|| {
            approval
                .options
                .iter()
                .find(|o| o.option_id.to_ascii_lowercase().contains("allow"))
        })
        .or_else(|| approval.options.first())
}

fn extract_selected_options(
    options: &[ConfigOption],
) -> (Option<String>, Option<String>, Option<String>) {
    let mut model = None;
    let mut mode = None;
    let mut thought = None;
    for opt in options {
        match opt.id.as_str() {
            "model" => model = Some(opt.current_value.clone()),
            "mode" => mode = Some(opt.current_value.clone()),
            "thought_level" => thought = Some(opt.current_value.clone()),
            _ => {}
        }
    }
    (model, mode, thought)
}
