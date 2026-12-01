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
use serde_json::Value;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::sync::{Mutex, mpsc, oneshot};
use tracing::debug;
use uuid::Uuid;

use crate::{AdapterError, AdapterEvent, AgentAdapter, SessionHandleInfo, spawn_cli_command};

struct ClaudeSessionState {
    cwd: PathBuf,
    started_once: bool,
    model: String,
    effort: String,
    mode: String,
    extra_env: HashMap<String, String>,
}

/// Real Claude Code CLI adapter (`claude -p --output-format stream-json --verbose --include-partial-messages`).
pub struct ClaudeCodeAdapter {
    binary_path: PathBuf,
    event_tx: mpsc::Sender<AdapterEvent>,
    sessions: Mutex<HashMap<String, ClaudeSessionState>>,
    cancel_handles: Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>,
    cached_version: Mutex<Option<String>>,
}

impl ClaudeCodeAdapter {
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
                model_id: "claude-opus-4-6".into(),
                name: "Claude Opus 4.6".into(),
            },
            AvailableModelInfo {
                model_id: "claude-sonnet-4-6".into(),
                name: "Claude Sonnet 4.6".into(),
            },
            AvailableModelInfo {
                model_id: "claude-haiku-4-5".into(),
                name: "Claude Haiku 4.5".into(),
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
                name: "Thinking Effort".into(),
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
                        value: "max".into(),
                        name: "Max".into(),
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
                        description: Some("Bypass permission prompts".into()),
                    },
                    ConfigChoice {
                        value: "accept-edits".into(),
                        name: "Accept Edits".into(),
                        description: Some("Auto-approve file edits".into()),
                    },
                    ConfigChoice {
                        value: "plan".into(),
                        name: "Plan".into(),
                        description: Some("Read-only planning mode".into()),
                    },
                    ConfigChoice {
                        value: "default".into(),
                        name: "Ask".into(),
                        description: Some("Default Claude Code permissions".into()),
                    },
                ],
            },
        ]
    }
}

#[async_trait]
impl AgentAdapter for ClaudeCodeAdapter {
    fn provider(&self) -> ProviderKind {
        ProviderKind::ClaudeCode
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
        let ver = raw.split_whitespace().next().map(ToString::to_string);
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
        let model = "claude-sonnet-4-6".to_string();
        let effort = "high".to_string();
        let mode = "turbo".to_string();
        self.sessions.lock().await.insert(
            session_id.clone(),
            ClaudeSessionState {
                cwd: cwd.to_path_buf(),
                started_once: false,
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
            .or_insert_with(|| ClaudeSessionState {
                cwd: cwd.to_path_buf(),
                started_once: true,
                model: "claude-sonnet-4-6".to_string(),
                effort: "high".to_string(),
                mode: "turbo".to_string(),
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
        _images: &[PromptImageAttachment],
    ) -> Result<(String, Option<TokenUsage>), AdapterError> {
        let (cwd, started_once, model, effort, mode, extra_env) = {
            let map = self.sessions.lock().await;
            let s = map.get(session_id).ok_or_else(|| {
                AdapterError::InvalidInput(format!("Claude Code session not found: {session_id}"))
            })?;
            (
                s.cwd.clone(),
                s.started_once,
                s.model.clone(),
                s.effort.clone(),
                s.mode.clone(),
                s.extra_env.clone(),
            )
        };

        let mut cmd = spawn_cli_command(&self.binary_path);
        if !extra_env.is_empty() {
            cmd.envs(&extra_env);
        }
        cmd.arg("-p")
            .arg("--output-format")
            .arg("stream-json")
            .arg("--verbose")
            .arg("--include-partial-messages");

        if started_once {
            cmd.arg("--resume").arg(session_id);
        } else {
            cmd.arg("--session-id").arg(session_id);
        }
        if !model.trim().is_empty() {
            cmd.arg("--model").arg(&model);
        }
        if !effort.trim().is_empty() {
            cmd.arg("--effort").arg(&effort);
        }
        match mode.as_str() {
            "turbo" | "auto" => {
                cmd.arg("--dangerously-skip-permissions");
            }
            "accept-edits" => {
                cmd.arg("--permission-mode").arg("acceptEdits");
            }
            "plan" => {
                cmd.arg("--permission-mode").arg("plan");
            }
            _ => {}
        }

        cmd.current_dir(&cwd)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);

        let mut child = cmd.spawn().map_err(|err| {
            AdapterError::SpawnFailed(format!(
                "failed to spawn Claude Code ({}): {err}",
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
            .ok_or_else(|| AdapterError::SpawnFailed("missing claude stdout".into()))?;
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
                        debug!(target: "claude_code_stderr", "{line}");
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
        let mut emitted_any_text = false;
        let mut final_usage: Option<TokenUsage> = None;
        let mut cancelled = false;
        let mut error_result: Option<String> = None;

        loop {
            tokio::select! {
                _ = &mut cancel_rx => {
                    cancelled = true;
                    let _ = child.kill().await;
                    break;
                }
                next = lines.next_line() => {
                    let Ok(Some(line)) = next else {
                        break;
                    };
                    let trimmed = line.trim();
                    if trimmed.is_empty() || !trimmed.starts_with('{') {
                        continue;
                    }
                    let Ok(val) = serde_json::from_str::<Value>(trimmed) else {
                        continue;
                    };
                    parse_claude_stream_event(
                        session_id,
                        &val,
                        &self.event_tx,
                        &mut emitted_any_text,
                        &mut final_usage,
                        &mut error_result,
                    )
                    .await;
                }
            }
        }

        self.cancel_handles.lock().await.remove(session_id);
        let status = child.wait().await.ok();
        let stderr_text = stderr_task.await.unwrap_or_default();

        if cancelled {
            return Ok(("cancelled".to_string(), final_usage));
        }
        if let Some(err_msg) = error_result {
            return Err(AdapterError::Protocol(err_msg));
        }
        if let Some(st) = status
            && !st.success()
            && !emitted_any_text
        {
            let msg = if stderr_text.trim().is_empty() {
                format!("Claude Code exited with status {}", st.code().unwrap_or(-1))
            } else {
                stderr_text.trim().to_string()
            };
            return Err(AdapterError::Protocol(msg));
        }

        if let Some(s) = self.sessions.lock().await.get_mut(session_id) {
            s.started_once = true;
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
            AdapterError::InvalidInput(format!("Claude Code session not found: {session_id}"))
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

async fn parse_claude_stream_event(
    session_id: &str,
    val: &Value,
    event_tx: &mpsc::Sender<AdapterEvent>,
    emitted_any_text: &mut bool,
    final_usage: &mut Option<TokenUsage>,
    error_result: &mut Option<String>,
) {
    let event_type = val.get("type").and_then(Value::as_str).unwrap_or("");
    match event_type {
        "stream_event" => {
            let Some(ev) = val.get("event") else { return };
            if ev.get("type").and_then(Value::as_str) == Some("content_block_delta")
                && let Some(delta) = ev.get("delta")
            {
                let d_type = delta.get("type").and_then(Value::as_str).unwrap_or("");
                if d_type == "text_delta"
                    && let Some(t) = delta.get("text").and_then(Value::as_str)
                    && !t.is_empty()
                {
                    *emitted_any_text = true;
                    let _ = event_tx
                        .send(AdapterEvent::AssistantDelta {
                            session_id: session_id.to_string(),
                            text: t.to_string(),
                            is_thought: false,
                        })
                        .await;
                } else if d_type == "thinking_delta"
                    && let Some(t) = delta.get("thinking").and_then(Value::as_str)
                    && !t.is_empty()
                {
                    let _ = event_tx
                        .send(AdapterEvent::AssistantDelta {
                            session_id: session_id.to_string(),
                            text: t.to_string(),
                            is_thought: true,
                        })
                        .await;
                }
            }
        }
        "assistant" => {
            if let Some(blocks) = val.pointer("/message/content").and_then(Value::as_array) {
                for b in blocks {
                    let b_type = b.get("type").and_then(Value::as_str).unwrap_or("");
                    if b_type == "tool_use" {
                        let id = b
                            .get("id")
                            .and_then(Value::as_str)
                            .unwrap_or("tool")
                            .to_string();
                        let name = b
                            .get("name")
                            .and_then(Value::as_str)
                            .unwrap_or("tool")
                            .to_string();
                        let input = b.get("input").cloned();
                        let _ = event_tx
                            .send(AdapterEvent::ToolCallUpdated {
                                session_id: session_id.to_string(),
                                tool: ToolCallInfo {
                                    id,
                                    name: name.clone(),
                                    title: Some(name),
                                    kind: Some("tool".into()),
                                    status: Some("running".into()),
                                    input,
                                    output: None,
                                    diff_stats: None,
                                },
                            })
                            .await;
                    }
                }
            }
        }
        "result" => {
            if val.get("is_error").and_then(Value::as_bool) == Some(true)
                && let Some(msg) = val.get("result").and_then(Value::as_str)
            {
                *error_result = Some(msg.to_string());
            } else if !*emitted_any_text
                && let Some(res_text) = val.get("result").and_then(Value::as_str)
                && !res_text.trim().is_empty()
            {
                *emitted_any_text = true;
                let _ = event_tx
                    .send(AdapterEvent::AssistantDelta {
                        session_id: session_id.to_string(),
                        text: res_text.to_string(),
                        is_thought: false,
                    })
                    .await;
            }
            if let Some(u) = val.get("usage") {
                *final_usage = Some(TokenUsage {
                    input_tokens: u.get("input_tokens").and_then(Value::as_u64).unwrap_or(0),
                    output_tokens: u.get("output_tokens").and_then(Value::as_u64).unwrap_or(0),
                    cached_read_tokens: u
                        .get("cache_read_input_tokens")
                        .and_then(Value::as_u64)
                        .unwrap_or(0),
                    thought_tokens: 0,
                });
            }
        }
        _ => {}
    }
}
