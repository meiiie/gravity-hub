pub mod event_bus;
pub mod state_db;

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;

use chrono::Utc;
use gravity_adapter::{AdapterError, AdapterEvent, AgentAdapter};
use gravity_protocol::{
    ApprovalRequest, ConfigOption, HubEvent, HubEventPayload, HubHealthResponse, ProjectGroup,
    PromptImageAttachment, ProviderKind, RunStatus, SessionDetail, SessionOrigin, SessionSummary,
    SlashCommandInfo, TimelineItem, TimelineItemKind, normalize_workspace_path,
};
use gravity_vault::{
    VaultRoots, VaultWatchEvent, VaultWatcherHandle, load_session_transcript, read_transcript_file,
    scan_all_sessions, start_vault_watcher,
};
use thiserror::Error;
use tokio::sync::{Mutex, RwLock, broadcast, mpsc};
use tracing::{debug, info, warn};

pub use event_bus::EventBus;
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
    config_options: Vec<ConfigOption>,
    slash_commands: Vec<SlashCommandInfo>,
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
            pending_approvals: RwLock::new(HashMap::new()),
            event_bus: Arc::new(EventBus::new()),
            watcher: Mutex::new(None),
        });

        // Initial instant cold-start catalog load from local Vault SQLite
        runtime.refresh_sessions_from_vault().await;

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

    pub fn subscribe_events(&self) -> broadcast::Receiver<HubEvent> {
        self.event_bus.subscribe()
    }

    pub async fn replay_events(&self, session_id: &str, after_seq: u64) -> Vec<HubEvent> {
        self.event_bus.replay_since(session_id, after_seq).await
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

        let hostname = std::env::var("COMPUTERNAME")
            .or_else(|_| std::env::var("HOSTNAME"))
            .unwrap_or_else(|_| "gravity-host".to_string())
            .to_ascii_lowercase();

        HubHealthResponse {
            status: "ok".to_string(),
            version: env!("CARGO_PKG_VERSION").to_string(),
            hostname,
            agy_available,
            agy_version,
            active_sessions,
            total_sessions,
            uptime_secs: self.started_at.elapsed().as_secs(),
        }
    }

    pub async fn list_projects(&self) -> Vec<ProjectGroup> {
        let sessions = self.sessions.read().await;
        let pinned = self
            .state_db
            .lock()
            .await
            .list_pinned_projects()
            .unwrap_or_default();

        let mut grouped: BTreeMap<String, ProjectGroup> = BTreeMap::new();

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
            let a_ts = a.sessions.first().map_or("", |s| s.updated_at.as_str());
            let b_ts = b.sessions.first().map_or("", |s| s.updated_at.as_str());
            b.active_count
                .cmp(&a.active_count)
                .then_with(|| b_ts.cmp(a_ts))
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

        // Load full disk transcript via Vault (fast, <5ms)
        let mut items = Vec::new();
        let mut next_offset = 0u64;
        if let Some(ref roots) = self.vault_roots
            && let Ok(Some(chunk)) = load_session_transcript(roots, session_id, 0)
        {
            next_offset = chunk.stats.next_offset;
            if summary.model.is_none() {
                summary.model = chunk.stats.latest_model;
            }
            items = chunk.items;
        }

        let (config_options, slash_commands) = {
            let mut live_map = self.live.write().await;
            let entry = live_map.entry(session_id.to_string()).or_default();
            entry.transcript_offset = next_offset;
            entry.next_step_index = items.last().map_or(0, |i| i.step_index + 1);
            if items.is_empty() && !entry.live_items.is_empty() {
                items = entry.live_items.clone();
            } else if !entry.live_items.is_empty() {
                // Append any in-memory live items whose step_index is newer than disk
                let disk_max = items.last().map_or(0, |i| i.step_index);
                for li in &entry.live_items {
                    if li.step_index > disk_max {
                        items.push(li.clone());
                    }
                }
            }
            (entry.config_options.clone(), entry.slash_commands.clone())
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
        raw_cwd: &str,
        initial_prompt: Option<String>,
    ) -> Result<SessionSummary, CoreError> {
        let adapter = self
            .adapter
            .as_ref()
            .ok_or_else(|| CoreError::AdapterUnavailable("agy CLI not found".into()))?;

        let norm = normalize_workspace_path(raw_cwd)
            .ok_or_else(|| CoreError::InvalidPath(raw_cwd.to_string()))?;
        let cwd_path = PathBuf::from(&norm.display_path);
        if !cwd_path.is_dir() {
            return Err(CoreError::InvalidPath(format!(
                "directory does not exist: {}",
                norm.display_path
            )));
        }

        let handle = adapter.create_session(&cwd_path).await?;
        let now = Utc::now().to_rfc3339();
        let (model, mode, thought_level) = extract_selected_options(&handle.config_options);

        let summary = SessionSummary {
            id: handle.session_id.clone(),
            provider: ProviderKind::Antigravity,
            origin: SessionOrigin::AntigravityAcp,
            title: "New Conversation".to_string(),
            preview: initial_prompt.clone().unwrap_or_default(),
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

        let _ = self.state_db.lock().await.pin_project(
            &norm.group_key,
            &norm.display_path,
            &norm.project_name,
        );

        let projects = self.list_projects().await;
        self.event_bus
            .emit(None, HubEventPayload::SessionsUpdated { projects })
            .await;

        if let Some(prompt) = initial_prompt
            && !prompt.trim().is_empty()
        {
            self.send_prompt(&summary.id, prompt, Vec::new()).await?;
        }

        Ok(summary)
    }

    pub async fn ensure_attached(&self, session_id: &str) -> Result<Vec<ConfigOption>, CoreError> {
        {
            let live_map = self.live.read().await;
            if let Some(state) = live_map.get(session_id)
                && state.attached_in_acp
            {
                return Ok(state.config_options.clone());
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
        let (model, mode, thought_level) = extract_selected_options(&handle.config_options);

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

        {
            let mut live_map = self.live.write().await;
            let state = live_map.entry(session_id.to_string()).or_default();
            state.attached_in_acp = true;
            state.config_options.clone_from(&handle.config_options);
        }

        self.event_bus
            .emit(
                Some(session_id.to_string()),
                HubEventPayload::ConfigOptionsUpdated {
                    options: handle.config_options.clone(),
                },
            )
            .await;

        Ok(handle.config_options)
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
            let item = TimelineItem {
                id: format!("live-{step}-user"),
                step_index: step,
                timestamp: Utc::now().to_rfc3339(),
                payload: TimelineItemKind::UserMessage { text: text.clone() },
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
        let options = adapter
            .set_config_option(session_id, config_id, value)
            .await?;
        let (model, mode, thought_level) = extract_selected_options(&options);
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
        {
            let mut live_map = self.live.write().await;
            let state = live_map.entry(session_id.to_string()).or_default();
            state.config_options.clone_from(&options);
        }
        self.event_bus
            .emit(
                Some(session_id.to_string()),
                HubEventPayload::ConfigOptionsUpdated {
                    options: options.clone(),
                },
            )
            .await;
        Ok(options)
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

    pub async fn refresh_sessions_from_vault(&self) {
        let Some(ref roots) = self.vault_roots else {
            return;
        };
        let roots_clone = roots.clone();
        let Ok(Ok(found)) =
            tokio::task::spawn_blocking(move || scan_all_sessions(&roots_clone)).await
        else {
            return;
        };

        let mut sessions = self.sessions.write().await;
        for mut incoming in found {
            if let Some(existing) = sessions.get(&incoming.id) {
                incoming.is_live_attached = existing.is_live_attached;
                if existing.is_live_attached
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
            }
            sessions.insert(incoming.id.clone(), incoming);
        }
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
                            if !incoming.title.is_empty()
                                && (existing.title.starts_with("Session ")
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
                    let current_status = {
                        let mut sessions = self.sessions.write().await;
                        if let Some(s) = sessions.get_mut(&session_id) {
                            s.title.clone_from(&title);
                            s.status
                        } else {
                            RunStatus::Idle
                        }
                    };
                    self.event_bus
                        .emit(
                            Some(session_id),
                            HubEventPayload::SessionStatusChanged {
                                status: current_status,
                                title: Some(title),
                            },
                        )
                        .await;
                    let projects = self.list_projects().await;
                    self.event_bus
                        .emit(None, HubEventPayload::SessionsUpdated { projects })
                        .await;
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
                    let (model, mode, thought_level) = extract_selected_options(&options);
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
                    {
                        let mut live_map = self.live.write().await;
                        live_map
                            .entry(session_id.clone())
                            .or_default()
                            .config_options
                            .clone_from(&options);
                    }
                    self.event_bus
                        .emit(
                            Some(session_id),
                            HubEventPayload::ConfigOptionsUpdated { options },
                        )
                        .await;
                }
                AdapterEvent::ApprovalRequested(approval) => {
                    let sid = approval.session_id.clone();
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
        while let Some(ev) = rx.recv().await {
            match ev {
                VaultWatchEvent::SummariesChanged => {
                    self.refresh_sessions_from_vault().await;
                    let projects = self.list_projects().await;
                    self.event_bus
                        .emit(None, HubEventPayload::SessionsUpdated { projects })
                        .await;
                }
                VaultWatchEvent::TranscriptChanged { session_id, path } => {
                    let (offset, in_flight) = {
                        let live_map = self.live.read().await;
                        live_map
                            .get(&session_id)
                            .map_or((0, false), |s| (s.transcript_offset, s.in_flight_acp_turn))
                    };
                    // Skip disk tailing for sessions currently streaming an active ACP turn to avoid duplicates.
                    if in_flight && offset == 0 {
                        continue;
                    }
                    let path_clone = path.clone();
                    let Ok(Ok(chunk)) = tokio::task::spawn_blocking(move || {
                        read_transcript_file(&path_clone, offset)
                    })
                    .await
                    else {
                        continue;
                    };
                    if chunk.items.is_empty() {
                        continue;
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
        }
    }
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
