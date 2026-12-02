use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use gravity_protocol::{
    AvailableModelInfo, ConfigChoice, ConfigOption, PromptImageAttachment, ProviderKind,
    SessionSummary, TokenUsage, ToolCallInfo,
};
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::sync::{Mutex, mpsc, oneshot};
use tracing::debug;
use uuid::Uuid;

use crate::{AdapterError, AdapterEvent, AgentAdapter, SessionHandleInfo, spawn_cli_command};

struct CodexSessionState {
    cwd: PathBuf,
    thread_id: Option<String>,
    model: String,
    effort: String,
    mode: String,
    extra_env: HashMap<String, String>,
}

/// Real Codex CLI adapter (`codex exec --json` + `codex exec resume <thread_id> --json`).
pub struct CodexAdapter {
    binary_path: PathBuf,
    event_tx: mpsc::Sender<AdapterEvent>,
    sessions: Mutex<HashMap<String, CodexSessionState>>,
    cancel_handles: Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>,
    cached_version: Mutex<Option<String>>,
}

impl CodexAdapter {
    pub fn new(binary_path: PathBuf, event_tx: mpsc::Sender<AdapterEvent>) -> Self {
        Self {
            binary_path,
            event_tx,
            sessions: Mutex::new(HashMap::new()),
            cancel_handles: Arc::new(Mutex::new(HashMap::new())),
            cached_version: Mutex::new(None),
        }
    }

    pub fn default_models() -> Vec<AvailableModelInfo> {
        vec![
            AvailableModelInfo {
                model_id: "default".into(),
                name: "Mặc định Codex".into(),
            },
            AvailableModelInfo {
                model_id: "gpt-5.4".into(),
                name: "GPT-5.4".into(),
            },
            AvailableModelInfo {
                model_id: "gpt-5.3-codex".into(),
                name: "GPT-5.3 Codex".into(),
            },
            AvailableModelInfo {
                model_id: "o3".into(),
                name: "o3".into(),
            },
        ]
    }

    fn build_config_options(model: &str, effort: &str, mode: &str) -> Vec<ConfigOption> {
        vec![
            ConfigOption {
                id: "model".into(),
                name: "Model".into(),
                category: "model".into(),
                current_value: model.to_string(),
                options: Self::default_models()
                    .into_iter()
                    .map(|m| ConfigChoice {
                        value: m.model_id,
                        name: m.name,
                        description: None,
                    })
                    .collect(),
            },
            ConfigOption {
                id: "thought_level".into(),
                name: "Reasoning Effort".into(),
                category: "thought_level".into(),
                current_value: effort.to_string(),
                options: vec![
                    ConfigChoice {
                        value: "low".into(),
                        name: "Low".into(),
                        description: None,
                    },
                    ConfigChoice {
                        value: "medium".into(),
                        name: "Medium".into(),
                        description: None,
                    },
                    ConfigChoice {
                        value: "high".into(),
                        name: "High".into(),
                        description: None,
                    },
                    ConfigChoice {
                        value: "xhigh".into(),
                        name: "Extra High".into(),
                        description: None,
                    },
                ],
            },
            ConfigOption {
                id: "mode".into(),
                name: "Mode".into(),
                category: "mode".into(),
                current_value: mode.to_string(),
                options: vec![
                    ConfigChoice {
                        value: "turbo".into(),
                        name: "Turbo".into(),
                        description: Some("Bypass approvals and sandbox".into()),
                    },
                    ConfigChoice {
                        value: "auto".into(),
                        name: "Full Auto".into(),
                        description: Some("Workspace-write sandbox auto-approval".into()),
                    },
                    ConfigChoice {
                        value: "plan".into(),
                        name: "Read-only".into(),
                        description: Some("Read-only sandbox".into()),
                    },
                ],
            },
        ]
    }
}

#[async_trait]
impl AgentAdapter for CodexAdapter {
    fn provider(&self) -> ProviderKind {
        ProviderKind::Codex
    }

    async fn version(&self) -> Option<String> {
        if let Some(v) = self.cached_version.lock().await.clone() {
            return Some(v);
        }
        let mut cmd = spawn_cli_command(&self.binary_path);
        cmd.arg("--version")
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        let out = tokio::time::timeout(Duration::from_secs(6), cmd.output())
            .await
            .ok()?
            .ok()?;
        let raw = String::from_utf8_lossy(&out.stdout).trim().to_string();
        let ver = raw.split_whitespace().last().map(ToString::to_string);
        *self.cached_version.lock().await = ver.clone();
        ver
    }

    async fn fetch_available_models(&self) -> Result<Vec<AvailableModelInfo>, AdapterError> {
        Ok(Self::default_models())
    }

    async fn list_sessions(&self) -> Result<Vec<SessionSummary>, AdapterError> {
        Ok(Vec::new())
    }

    async fn create_session(&self, cwd: &Path) -> Result<SessionHandleInfo, AdapterError> {
        let session_id = Uuid::new_v4().to_string();
        let model = "default".to_string();
        let effort = "high".to_string();
        let mode = "turbo".to_string();
        self.sessions.lock().await.insert(
            session_id.clone(),
            CodexSessionState {
                cwd: cwd.to_path_buf(),
                thread_id: None,
                model: model.clone(),
                effort: effort.clone(),
                mode: mode.clone(),
                extra_env: HashMap::new(),
            },
        );
        Ok(SessionHandleInfo {
            session_id,
            config_options: Self::build_config_options(&model, &effort, &mode),
            available_models: Self::default_models(),
            account_tier: None,
        })
    }

    async fn configure_session_env(
        &self,
        session_id: &str,
        env: HashMap<String, String>,
    ) -> Result<(), AdapterError> {
        if let Some(state) = self.sessions.lock().await.get_mut(session_id) {
            state.extra_env.extend(env);
        }
        Ok(())
    }

    async fn resume_session(
        &self,
        session_id: &str,
        cwd: &Path,
    ) -> Result<SessionHandleInfo, AdapterError> {
        let mut map = self.sessions.lock().await;
        let state = map
            .entry(session_id.to_string())
            .or_insert_with(|| CodexSessionState {
                cwd: cwd.to_path_buf(),
                thread_id: Some(session_id.to_string()),
                model: "gpt-5.4".to_string(),
                effort: "high".to_string(),
                mode: "auto".to_string(),
                extra_env: HashMap::new(),
            });
        state.cwd = cwd.to_path_buf();
        Ok(SessionHandleInfo {
            session_id: session_id.to_string(),
            config_options: Self::build_config_options(&state.model, &state.effort, &state.mode),
            available_models: Self::default_models(),
            account_tier: None,
        })
    }

    async fn send_prompt(
        &self,
        session_id: &str,
        text: &str,
        images: &[PromptImageAttachment],
    ) -> Result<(String, Option<TokenUsage>), AdapterError> {
        let (cwd, thread_id, model, effort, mode, extra_env) = {
            let map = self.sessions.lock().await;
            let s = map.get(session_id).ok_or_else(|| {
                AdapterError::InvalidInput(format!("Codex session not found: {session_id}"))
            })?;
            (
                s.cwd.clone(),
                s.thread_id.clone(),
                s.model.clone(),
                s.effort.clone(),
                s.mode.clone(),
                s.extra_env.clone(),
            )
        };

        // Stage attached images into a scoped temp dir for `codex exec -i <file>`
        let mut _temp_dir = None;
        let mut image_paths = Vec::new();
        if !images.is_empty()
            && let Ok(td) = tempfile::tempdir()
        {
            for (idx, img) in images.iter().enumerate() {
                if let Some(bytes) = decode_base64_simple(&img.data_base64) {
                    let ext = if img.mime_type.contains("png") {
                        "png"
                    } else if img.mime_type.contains("webp") {
                        "webp"
                    } else {
                        "jpg"
                    };
                    let p = td.path().join(format!("img_{idx}.{ext}"));
                    if std::fs::write(&p, bytes).is_ok() {
                        image_paths.push(p);
                    }
                }
            }
            _temp_dir = Some(td);
        }

        let mut cmd = spawn_cli_command(&self.binary_path);
        if !extra_env.is_empty() {
            cmd.envs(&extra_env);
        }
        cmd.arg("exec");
        if let Some(ref tid) = thread_id {
            // `codex exec resume [OPTIONS] [SESSION_ID] [PROMPT]`
            cmd.arg("resume").arg("--json").arg("--skip-git-repo-check");
            if !model.trim().is_empty() && model.trim() != "default" {
                cmd.arg("-m").arg(&model);
            }
            if !effort.trim().is_empty() {
                cmd.arg("-c")
                    .arg(format!("model_reasoning_effort=\"{effort}\""));
            }
            if mode == "turbo" || mode == "auto" {
                cmd.arg("--dangerously-bypass-approvals-and-sandbox");
            }
            for p in &image_paths {
                cmd.arg("-i").arg(p);
            }
            cmd.arg(tid).arg("-");
        } else {
            // `codex exec [OPTIONS] [PROMPT]`
            cmd.arg("-C")
                .arg(&cwd)
                .arg("--json")
                .arg("--skip-git-repo-check");
            if !model.trim().is_empty() && model.trim() != "default" {
                cmd.arg("-m").arg(&model);
            }
            if !effort.trim().is_empty() {
                cmd.arg("-c")
                    .arg(format!("model_reasoning_effort=\"{effort}\""));
            }
            match mode.as_str() {
                "turbo" => {
                    cmd.arg("--dangerously-bypass-approvals-and-sandbox");
                }
                "plan" => {
                    cmd.arg("-s").arg("read-only");
                }
                _ => {
                    cmd.arg("--approve-for-me");
                }
            }
            for p in &image_paths {
                cmd.arg("-i").arg(p);
            }
            cmd.arg("-");
        }

        cmd.current_dir(&cwd)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);

        let mut child = cmd.spawn().map_err(|err| {
            AdapterError::SpawnFailed(format!(
                "failed to spawn Codex ({}): {err}",
                self.binary_path.display()
            ))
        })?;

        if let Some(mut stdin) = child.stdin.take() {
            let _ = stdin.write_all(text.as_bytes()).await;
            let _ = stdin.shutdown().await;
        }

        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| AdapterError::SpawnFailed("missing codex stdout".into()))?;
        let stderr = child.stderr.take();

        let (cancel_tx, mut cancel_rx) = oneshot::channel::<()>();
        self.cancel_handles
            .lock()
            .await
            .insert(session_id.to_string(), cancel_tx);

        let stderr_task = tokio::spawn(async move {
            let mut err_buf = String::new();
            if let Some(se) = stderr {
                let mut reader = BufReader::new(se).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    if !line.trim().is_empty() {
                        debug!(target: "codex_stderr", "{line}");
                        if err_buf.len() < 4096 {
                            err_buf.push_str(&line);
                            err_buf.push('\n');
                        }
                    }
                }
            }
            err_buf
        });

        let mut lines = BufReader::new(stdout).lines();
        let mut discovered_thread_id: Option<String> = None;
        let mut final_usage: Option<TokenUsage> = None;
        let mut emitted_any = false;
        let mut cancelled = false;
        let mut error_msg: Option<String> = None;
        let mut sent_text_by_item: HashMap<String, usize> = HashMap::new();

        loop {
            tokio::select! {
                _ = &mut cancel_rx => {
                    cancelled = true;
                    let _ = child.kill().await;
                    break;
                }
                next = lines.next_line() => {
                    let Ok(Some(line)) = next else { break };
                    let trimmed = line.trim();
                    if trimmed.is_empty() || !trimmed.starts_with('{') {
                        continue;
                    }
                    let Ok(val) = serde_json::from_str::<Value>(trimmed) else {
                        continue;
                    };
                    let ev_type = val.get("type").and_then(Value::as_str).unwrap_or("");
                    match ev_type {
                        "thread.started" => {
                            if let Some(tid) = val.get("thread_id").and_then(Value::as_str) {
                                discovered_thread_id = Some(tid.to_string());
                            }
                        }
                        "item.started" | "item.updated" | "item.completed" => {
                            if let Some(item) = val.get("item") {
                                handle_codex_item(
                                    session_id,
                                    ev_type,
                                    item,
                                    &self.event_tx,
                                    &mut sent_text_by_item,
                                    &mut emitted_any,
                                )
                                .await;
                            }
                        }
                        "turn.completed" => {
                            if let Some(u) = val.get("usage") {
                                final_usage = Some(TokenUsage {
                                    input_tokens: u.get("input_tokens").and_then(Value::as_u64).unwrap_or(0),
                                    output_tokens: u.get("output_tokens").and_then(Value::as_u64).unwrap_or(0),
                                    cached_read_tokens: u
                                        .get("cached_input_tokens")
                                        .and_then(Value::as_u64)
                                        .unwrap_or(0),
                                    thought_tokens: 0,
                                });
                            }
                        }
                        "error" | "turn.failed" => {
                            if let Some(msg) = val
                                .get("message")
                                .or_else(|| val.pointer("/error/message"))
                                .and_then(Value::as_str)
                            {
                                error_msg = Some(msg.to_string());
                            }
                        }
                        _ => {}
                    }
                }
            }
        }

        self.cancel_handles.lock().await.remove(session_id);
        let status = child.wait().await.ok();
        let stderr_text = stderr_task.await.unwrap_or_default();

        if let Some(tid) = discovered_thread_id
            && let Some(s) = self.sessions.lock().await.get_mut(session_id)
        {
            s.thread_id = Some(tid);
        }

        if cancelled {
            return Ok(("cancelled".to_string(), final_usage));
        }
        if let Some(msg) = error_msg {
            return Err(AdapterError::Protocol(msg));
        }
        if let Some(st) = status
            && !st.success()
            && !emitted_any
        {
            let msg = if stderr_text.trim().is_empty() {
                format!("Codex exited with status {}", st.code().unwrap_or(-1))
            } else {
                stderr_text.trim().to_string()
            };
            return Err(AdapterError::Protocol(msg));
        }
        Ok(("end_turn".to_string(), final_usage))
    }

    async fn cancel_turn(&self, session_id: &str) -> Result<(), AdapterError> {
        if let Some(tx) = self.cancel_handles.lock().await.remove(session_id) {
            let _ = tx.send(());
        }
        Ok(())
    }

    async fn set_config_option(
        &self,
        session_id: &str,
        config_id: &str,
        value: &str,
    ) -> Result<Vec<ConfigOption>, AdapterError> {
        let mut map = self.sessions.lock().await;
        let s = map.get_mut(session_id).ok_or_else(|| {
            AdapterError::InvalidInput(format!("Codex session not found: {session_id}"))
        })?;
        match config_id {
            "model" => s.model = value.to_string(),
            "thought_level" => s.effort = value.to_string(),
            "mode" => s.mode = value.to_string(),
            _ => {}
        }
        Ok(Self::build_config_options(&s.model, &s.effort, &s.mode))
    }

    async fn respond_approval(
        &self,
        _request_id: &str,
        _option_id: Option<&str>,
        _cancelled: bool,
    ) -> Result<(), AdapterError> {
        Ok(())
    }
}

async fn handle_codex_item(
    session_id: &str,
    ev_type: &str,
    item: &Value,
    event_tx: &mpsc::Sender<AdapterEvent>,
    sent_text_by_item: &mut HashMap<String, usize>,
    emitted_any: &mut bool,
) {
    let item_id = item
        .get("id")
        .and_then(Value::as_str)
        .unwrap_or("item")
        .to_string();
    let item_type = item.get("type").and_then(Value::as_str).unwrap_or("");
    match item_type {
        "agent_message" | "reasoning" => {
            let Some(full_text) = item.get("text").and_then(Value::as_str) else {
                return;
            };
            let prev_len = *sent_text_by_item.get(&item_id).unwrap_or(&0);
            if full_text.len() > prev_len {
                let delta = &full_text[prev_len..];
                sent_text_by_item.insert(item_id, full_text.len());
                *emitted_any = true;
                let _ = event_tx
                    .send(AdapterEvent::AssistantDelta {
                        session_id: session_id.to_string(),
                        text: delta.to_string(),
                        is_thought: item_type == "reasoning",
                    })
                    .await;
            }
        }
        "command_execution" => {
            let cmd = item
                .get("command")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let output = item.get("aggregated_output").and_then(Value::as_str);
            let status = if ev_type == "item.completed" {
                "completed"
            } else {
                "running"
            };
            let _ = event_tx
                .send(AdapterEvent::ToolCallUpdated {
                    session_id: session_id.to_string(),
                    tool: ToolCallInfo {
                        id: item_id,
                        name: "run_command".into(),
                        title: Some(cmd.clone()),
                        kind: Some("command".into()),
                        status: Some(status.into()),
                        input: Some(json!({ "CommandLine": cmd })),
                        output: output.map(|o| Value::String(o.to_string())),
                        diff_stats: None,
                    },
                })
                .await;
        }
        "file_change" => {
            let status = if ev_type == "item.completed" {
                "completed"
            } else {
                "running"
            };
            let _ = event_tx
                .send(AdapterEvent::ToolCallUpdated {
                    session_id: session_id.to_string(),
                    tool: ToolCallInfo {
                        id: item_id,
                        name: "edit_file".into(),
                        title: Some("File change".into()),
                        kind: Some("edit".into()),
                        status: Some(status.into()),
                        input: item.get("changes").cloned(),
                        output: None,
                        diff_stats: None,
                    },
                })
                .await;
        }
        _ => {}
    }
}

fn decode_base64_simple(input: &str) -> Option<Vec<u8>> {
    const TABLE: [i8; 128] = {
        let mut t = [-1i8; 128];
        let mut i = 0u8;
        while i < 26 {
            t[(b'A' + i) as usize] = i.cast_signed();
            t[(b'a' + i) as usize] = (i + 26).cast_signed();
            i += 1;
        }
        let mut d = 0u8;
        while d < 10 {
            t[(b'0' + d) as usize] = (d + 52).cast_signed();
            d += 1;
        }
        t[b'+' as usize] = 62;
        t[b'/' as usize] = 63;
        t
    };
    let clean: Vec<u8> = input
        .bytes()
        .filter(|&b| !b.is_ascii_whitespace())
        .collect();
    let mut out = Vec::with_capacity(clean.len() * 3 / 4);
    let mut i = 0;
    while i + 3 < clean.len() {
        let c0 = *TABLE.get(clean[i] as usize)?;
        let c1 = *TABLE.get(clean[i + 1] as usize)?;
        if c0 < 0 || c1 < 0 {
            return None;
        }
        out.push(((c0 as u8) << 2) | ((c1 as u8) >> 4));
        if clean[i + 2] != b'=' {
            let c2 = *TABLE.get(clean[i + 2] as usize)?;
            if c2 < 0 {
                return None;
            }
            out.push(((c1 as u8) << 4) | ((c2 as u8) >> 2));
            if clean[i + 3] != b'=' {
                let c3 = *TABLE.get(clean[i + 3] as usize)?;
                if c3 < 0 {
                    return None;
                }
                out.push(((c2 as u8) << 6) | (c3 as u8));
            }
        }
        i += 4;
    }
    Some(out)
}
