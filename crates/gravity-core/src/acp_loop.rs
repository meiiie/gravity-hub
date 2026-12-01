use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;

use chrono::Utc;
use gravity_adapter::AdapterEvent;
use gravity_protocol::{
    ConfigOption, CreateSessionRequest, HubEventPayload, PromptImageAttachment, ProviderKind,
    RunStatus, SessionSummary, TimelineItem, TimelineItemKind, WorktreeMode,
};
use gravity_vault::title_quality_score_str;
use tokio::sync::mpsc;
use tracing::{debug, info, warn};

use crate::config::{
    augment_config_options, extract_selected_options, parse_transcript_model_against,
    resolve_session_workspace, select_turbo_allow_option,
};
use crate::{CoreError, HubRuntime};

impl HubRuntime {
    pub async fn create_session(
        self: &Arc<Self>,
        req: CreateSessionRequest,
    ) -> Result<SessionSummary, CoreError> {
        let provider = req.provider.unwrap_or(ProviderKind::Antigravity);
        let resolved_account = self
            .resolve_account_for_session(provider, req.account_id.as_deref())
            .await;
        let adapter = self
            .adapter_for_provider_account(provider, resolved_account.as_ref())
            .await?;

        let (base_cwd_path, norm) = resolve_session_workspace(&req.cwd)?;

        // Smart 3-Mode Workspace Policy (Method B):
        // - Isolated: allocate dedicated git worktree (gracefully falls back to shared if non-Git)
        // - Auto: allocate isolated worktree when spawned as a sub-worker on a Git repo
        // - Shared / ReadOnly: run directly on base workspace
        let requested_wt_mode = req.worktree_mode.unwrap_or(WorktreeMode::Auto);
        let should_isolate = matches!(requested_wt_mode, WorktreeMode::Isolated)
            || (matches!(requested_wt_mode, WorktreeMode::Auto) && req.parent_session_id.is_some());

        let mut wt_alloc = None;
        let effective_cwd = if should_isolate {
            let role_hint = req
                .role_label
                .as_deref()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(provider.short_badge());
            match crate::worktree::create_isolated_worktree(&base_cwd_path, role_hint) {
                Ok(alloc) => {
                    info!(
                        "allocated isolated worktree {} (branch {}) for {:?}",
                        alloc.worktree_path.display(),
                        alloc.branch_name,
                        provider
                    );
                    let path = alloc.worktree_path.clone();
                    wt_alloc = Some(alloc);
                    path
                }
                Err(reason) => {
                    debug!("worktree fallback to shared workspace: {reason}");
                    base_cwd_path.clone()
                }
            }
        } else {
            base_cwd_path.clone()
        };

        let handle = adapter.create_session(&effective_cwd).await?;

        // Inject per-harness account isolation env + Cross-Harness Bus env + CARGO_TARGET_DIR
        let mut launch_env: HashMap<String, String> = self.bus_env.clone();
        launch_env.insert("GRAVITY_SESSION_ID".to_string(), handle.session_id.clone());
        if let Some(ref alloc) = wt_alloc
            && let Some(ref target_dir) = alloc.cargo_target_dir
        {
            launch_env.insert(
                "CARGO_TARGET_DIR".to_string(),
                target_dir.to_string_lossy().to_string(),
            );
        }
        if let Some(ref acc) = resolved_account
            && !acc.is_default
        {
            match provider {
                ProviderKind::ClaudeCode => {
                    if let Some(ref dir) = acc.profile_dir {
                        let _ = std::fs::create_dir_all(dir);
                        launch_env.insert("CLAUDE_CONFIG_DIR".to_string(), dir.clone());
                    }
                }
                ProviderKind::Codex => {
                    if let Some(ref dir) = acc.profile_dir {
                        let _ = std::fs::create_dir_all(dir);
                        launch_env.insert("CODEX_HOME".to_string(), dir.clone());
                    }
                }
                ProviderKind::OpenCode => {
                    if let Some(ref dir) = acc.profile_dir {
                        let data_d = PathBuf::from(dir).join("data");
                        let cfg_d = PathBuf::from(dir).join("config");
                        let _ = std::fs::create_dir_all(&data_d);
                        let _ = std::fs::create_dir_all(&cfg_d);
                        launch_env.insert(
                            "XDG_DATA_HOME".to_string(),
                            data_d.to_string_lossy().to_string(),
                        );
                        launch_env.insert(
                            "XDG_CONFIG_HOME".to_string(),
                            cfg_d.to_string_lossy().to_string(),
                        );
                    }
                }
                ProviderKind::NekoCore => {
                    if let Some(ref prof) = acc.profile_name {
                        launch_env.insert("NEKO_PROFILE".to_string(), prof.clone());
                    }
                }
                ProviderKind::Antigravity => {}
            }
        }
        let _ = adapter
            .configure_session_env(&handle.session_id, launch_env)
            .await;

        let now = Utc::now().to_rfc3339();
        let default_mode = self.settings.read().await.default_mode.clone();
        let requested_mode = req.mode.as_deref().unwrap_or(default_mode.as_str());

        let (model, mode, thought_level) = extract_selected_options(&handle.config_options);

        let mut summary = SessionSummary {
            id: handle.session_id.clone(),
            provider,
            origin: provider.default_origin(),
            title: if req.is_butler {
                "Quản gia GravityHub".to_string()
            } else if let Some(ref role) = req.role_label {
                format!("{role} · {}", provider.display_name())
            } else {
                "New Conversation".to_string()
            },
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
            background_tasks: Vec::new(),
            account_id: resolved_account.as_ref().map(|a| a.id.clone()),
            account_label: resolved_account.as_ref().map(|a| a.label.clone()),
            worktree_path: wt_alloc
                .as_ref()
                .map(|w| w.worktree_path.to_string_lossy().to_string()),
            worktree_branch: wt_alloc.as_ref().map(|w| w.branch_name.clone()),
            parent_session_id: req.parent_session_id.clone(),
            role_label: req.role_label.clone(),
            is_butler: req.is_butler,
        };

        self.sessions
            .write()
            .await
            .insert(summary.id.clone(), summary.clone());

        if provider == ProviderKind::Antigravity {
            self.record_live_session_metadata(
                &handle.config_options,
                &handle.available_models,
                handle.account_tier.as_ref(),
            )
            .await;
        }
        {
            let mut live_map = self.live.write().await;
            let state = live_map.entry(summary.id.clone()).or_default();
            state.attached_in_acp = true;
            state.disk_cache_loaded = provider != ProviderKind::Antigravity;
            state.config_options.clone_from(&handle.config_options);
        }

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
        self.record_pinned_in_memory(&norm.group_key, &norm.display_path, &norm.project_name)
            .await;

        let projects = self.list_projects().await;
        self.event_bus
            .emit(None, HubEventPayload::SessionsUpdated { projects })
            .await;

        if provider != ProviderKind::Antigravity {
            if let Some(prompt_title) = req
                .initial_prompt
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                let derived = prompt_title
                    .lines()
                    .next()
                    .unwrap_or(prompt_title)
                    .chars()
                    .take(64)
                    .collect::<String>();
                if !derived.is_empty() {
                    summary.title = derived;
                    if let Some(s) = self.sessions.write().await.get_mut(&summary.id) {
                        s.title.clone_from(&summary.title);
                    }
                }
            }
            let _ = self
                .state_db
                .lock()
                .await
                .save_harness_session(&summary, &[]);
        }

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
        let default_mode = self.settings.read().await.default_mode.clone();
        {
            let live_map = self.live.read().await;
            if let Some(state) = live_map.get(session_id)
                && state.attached_in_acp
            {
                let eff_mode = state.custom_mode.as_deref().or(Some(default_mode.as_str()));
                let (parsed_model, parsed_tl) =
                    state.cached_model.as_deref().map_or((None, None), |raw| {
                        parse_transcript_model_against(raw, &state.config_options)
                    });
                let inferred_model = (!state.user_set_model).then_some(parsed_model).flatten();
                let inferred_tl = (!state.user_set_thought_level)
                    .then_some(parsed_tl)
                    .flatten();
                return Ok(augment_config_options(
                    &state.config_options,
                    eff_mode,
                    inferred_model.as_deref(),
                    inferred_tl,
                ));
            }
        }

        let adapter = self.adapter_for_session(session_id).await?;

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

        let handle = match adapter.resume_session(session_id, &cwd_path).await {
            Ok(h) => h,
            Err(primary_err) => {
                if let Some(alt) = self.alternate_adapter_for_session(&adapter).await {
                    match alt.resume_session(session_id, &cwd_path).await {
                        Ok(h) => h,
                        Err(_) => return Err(primary_err.into()),
                    }
                } else {
                    return Err(primary_err.into());
                }
            }
        };
        self.record_live_session_metadata(
            &handle.config_options,
            &handle.available_models,
            handle.account_tier.as_ref(),
        )
        .await;
        let (custom_mode, inferred_model, inferred_tl) = {
            let mut live_map = self.live.write().await;
            let state = live_map.entry(session_id.to_string()).or_default();
            state.attached_in_acp = true;
            state.config_options.clone_from(&handle.config_options);
            if state.custom_mode.is_none() && !default_mode.trim().is_empty() {
                state.custom_mode = Some(default_mode.clone());
            }
            let (pm, pt) = state.cached_model.as_deref().map_or((None, None), |raw| {
                parse_transcript_model_against(raw, &handle.config_options)
            });
            let m = (!state.user_set_model).then_some(pm).flatten();
            let tl = (!state.user_set_thought_level).then_some(pt).flatten();
            (state.custom_mode.clone(), m, tl)
        };

        let augmented = augment_config_options(
            &handle.config_options,
            custom_mode.as_deref(),
            inferred_model.as_deref(),
            inferred_tl,
        );
        self.apply_selected_options_to_summary(session_id, &augmented, true)
            .await;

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
        let adapter = self.adapter_for_session(session_id).await?;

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
            let mut result = adapter.send_prompt(&sid, &text, &images).await;
            if let Err(ref err) = result {
                let err_lower = err.to_string().to_ascii_lowercase();
                if err_lower.contains("trajectory not found") || err_lower.contains("not_found") {
                    // Clear stale attach bit and try re-attaching on current or alternate engine
                    if let Some(state) = rt.live.write().await.get_mut(&sid) {
                        state.attached_in_acp = false;
                    }
                    let cwd_path = {
                        rt.sessions
                            .read()
                            .await
                            .get(&sid)
                            .and_then(|s| s.project_path.as_deref())
                            .map(PathBuf::from)
                            .filter(|p| p.is_dir())
                            .or_else(dirs::home_dir)
                            .unwrap_or_else(|| PathBuf::from("."))
                    };
                    if adapter.resume_session(&sid, &cwd_path).await.is_ok() {
                        if let Some(state) = rt.live.write().await.get_mut(&sid) {
                            state.attached_in_acp = true;
                        }
                        result = adapter.send_prompt(&sid, &text, &images).await;
                    } else if let Some(alt) = rt.alternate_adapter_for_session(&adapter).await
                        && alt.resume_session(&sid, &cwd_path).await.is_ok()
                    {
                        if let Some(state) = rt.live.write().await.get_mut(&sid) {
                            state.attached_in_acp = true;
                        }
                        result = alt.send_prompt(&sid, &text, &images).await;
                    }
                }
            }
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

                    // Persist non-Antigravity harness sessions (Claude Code, Codex, OpenCode, NekoCore)
                    if let Some(s) = rt.sessions.read().await.get(&sid).cloned()
                        && s.provider != ProviderKind::Antigravity
                    {
                        let items = rt
                            .live
                            .read()
                            .await
                            .get(&sid)
                            .map(|st| st.live_items.clone())
                            .unwrap_or_default();
                        let _ = rt.state_db.lock().await.save_harness_session(&s, &items);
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
                    let raw_err = err.to_string();
                    let lower_err = raw_err.to_ascii_lowercase();
                    let friendly_msg = if lower_err.contains("trajectory not found")
                        || lower_err.contains("not_found")
                    {
                        "Không tìm thấy dữ liệu hội thoại này trên máy chủ (có thể phiên đã bị xóa hoặc đang bị khóa). Hãy đồng bộ lại hoặc mở Hội thoại mới.".to_string()
                    } else {
                        raw_err
                    };
                    {
                        let mut live_map = rt.live.write().await;
                        if let Some(state) = live_map.get_mut(&sid) {
                            state.in_flight_acp_turn = false;
                            if lower_err.contains("trajectory not found") {
                                state.attached_in_acp = false;
                            }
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
                                message: friendly_msg,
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
        let adapter = self.adapter_for_session(session_id).await?;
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
        let adapter = self.adapter_for_session(session_id).await?;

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
        self.record_live_catalog(&options).await;

        let (custom_mode, inferred_model, inferred_tl) = {
            let mut live_map = self.live.write().await;
            let state = live_map.entry(session_id.to_string()).or_default();
            if let Some((_, cm)) = custom_mode_choice {
                state.custom_mode = cm;
            }
            if config_id == "model" {
                state.user_set_model = true;
            }
            if config_id == "thought_level" {
                state.user_set_thought_level = true;
            }
            state.config_options.clone_from(&options);
            let (pm, pt) = state.cached_model.as_deref().map_or((None, None), |raw| {
                parse_transcript_model_against(raw, &options)
            });
            let m = (!state.user_set_model).then_some(pm).flatten();
            let tl = (!state.user_set_thought_level).then_some(pt).flatten();
            (state.custom_mode.clone(), m, tl)
        };

        let augmented = augment_config_options(
            &options,
            custom_mode.as_deref(),
            inferred_model.as_deref(),
            inferred_tl,
        );
        self.apply_selected_options_to_summary(session_id, &augmented, false)
            .await;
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
        let approval = self.pending_approvals.write().await.remove(request_id);
        let adapter = if let Some(ref req) = approval {
            self.adapter_for_session(&req.session_id).await?
        } else {
            Arc::clone(
                self.adapter
                    .as_ref()
                    .ok_or_else(|| CoreError::AdapterUnavailable("agy CLI not found".into()))?,
            )
        };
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

    pub(crate) async fn run_adapter_event_loop(
        self: Arc<Self>,
        mut rx: mpsc::Receiver<AdapterEvent>,
    ) {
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
                    self.record_live_catalog(&options).await;
                    let (custom_mode, inferred_model, inferred_tl) = {
                        let mut live_map = self.live.write().await;
                        let entry = live_map.entry(session_id.clone()).or_default();
                        entry.config_options.clone_from(&options);
                        let (pm, pt) = entry.cached_model.as_deref().map_or((None, None), |raw| {
                            parse_transcript_model_against(raw, &options)
                        });
                        let m = (!entry.user_set_model).then_some(pm).flatten();
                        let tl = (!entry.user_set_thought_level).then_some(pt).flatten();
                        (entry.custom_mode.clone(), m, tl)
                    };
                    let augmented = augment_config_options(
                        &options,
                        custom_mode.as_deref(),
                        inferred_model.as_deref(),
                        inferred_tl,
                    );
                    self.apply_selected_options_to_summary(&session_id, &augmented, false)
                        .await;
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

    pub(crate) async fn apply_selected_options_to_summary(
        &self,
        session_id: &str,
        augmented: &[ConfigOption],
        mark_attached: bool,
    ) {
        let (model, mode, thought_level) = extract_selected_options(augmented);
        let mut sessions = self.sessions.write().await;
        if let Some(s) = sessions.get_mut(session_id) {
            if mark_attached {
                s.is_live_attached = true;
            }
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
}
