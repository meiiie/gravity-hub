use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use async_trait::async_trait;
use chrono::Utc;
use gravity_protocol::{
    ApprovalOption, ApprovalRequest, ConfigChoice, ConfigOption, PromptImageAttachment,
    ProviderKind, SessionOrigin, SessionSummary, SlashCommandInfo, TokenUsage, ToolCallInfo,
    normalize_workspace_path,
};
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::{Mutex, mpsc, oneshot};
use tracing::{debug, error, info, warn};
use uuid::Uuid;

use crate::{AdapterError, AdapterEvent, AgentAdapter, SessionHandleInfo};

const RPC_TIMEOUT: Duration = Duration::from_secs(30);

type PendingRpcMap = Arc<Mutex<HashMap<u64, oneshot::Sender<Result<Value, AdapterError>>>>>;

struct PendingApproval {
    rpc_id: Value,
    is_question: bool,
    valid_option_ids: Vec<String>,
}

struct AcpProcessState {
    _child: Child,
    write_tx: mpsc::Sender<String>,
    pending_rpc: PendingRpcMap,
    pending_approvals: Arc<Mutex<HashMap<String, PendingApproval>>>,
    agent_version: Option<String>,
}

pub struct AntigravityAcpAdapter {
    binary_path: PathBuf,
    default_cwd: PathBuf,
    next_id: AtomicU64,
    event_tx: mpsc::Sender<AdapterEvent>,
    process: Mutex<Option<AcpProcessState>>,
}

impl AntigravityAcpAdapter {
    pub fn new(
        binary_path: PathBuf,
        default_cwd: PathBuf,
        event_tx: mpsc::Sender<AdapterEvent>,
    ) -> Self {
        Self {
            binary_path,
            default_cwd,
            next_id: AtomicU64::new(1),
            event_tx,
            process: Mutex::new(None),
        }
    }

    pub fn binary_path(&self) -> &Path {
        &self.binary_path
    }

    async fn ensure_running(
        &self,
    ) -> Result<(mpsc::Sender<String>, PendingRpcMap, Option<String>), AdapterError> {
        let mut guard = self.process.lock().await;
        if let Some(ref state) = *guard
            && !state.write_tx.is_closed()
        {
            return Ok((
                state.write_tx.clone(),
                Arc::clone(&state.pending_rpc),
                state.agent_version.clone(),
            ));
        }

        info!(
            "spawning multiplexed agy acp engine: {}",
            self.binary_path.display()
        );

        let mut cmd = Command::new(&self.binary_path);
        cmd.arg("acp")
            .current_dir(&self.default_cwd)
            .env("AGY_CLI_DISABLE_AUTO_UPDATE", "true")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);

        let mut child = cmd.spawn().map_err(|err| {
            AdapterError::SpawnFailed(format!(
                "failed to spawn {}: {err}",
                self.binary_path.display()
            ))
        })?;

        let mut stdin = child
            .stdin
            .take()
            .ok_or_else(|| AdapterError::SpawnFailed("missing child stdin".into()))?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| AdapterError::SpawnFailed("missing child stdout".into()))?;
        let stderr = child
            .stderr
            .take()
            .ok_or_else(|| AdapterError::SpawnFailed("missing child stderr".into()))?;

        let (write_tx, mut write_rx) = mpsc::channel::<String>(256);
        let pending_rpc: PendingRpcMap = Arc::new(Mutex::new(HashMap::new()));
        let pending_approvals: Arc<Mutex<HashMap<String, PendingApproval>>> =
            Arc::new(Mutex::new(HashMap::new()));

        // Writer task
        tokio::spawn(async move {
            while let Some(line) = write_rx.recv().await {
                if let Err(err) = stdin.write_all(line.as_bytes()).await {
                    error!("acp stdin write failed: {err}");
                    break;
                }
                if let Err(err) = stdin.write_all(b"\n").await {
                    error!("acp stdin newline failed: {err}");
                    break;
                }
                if let Err(err) = stdin.flush().await {
                    error!("acp stdin flush failed: {err}");
                    break;
                }
            }
        });

        // Stderr drain task
        tokio::spawn(async move {
            let mut lines = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let trimmed = line.trim();
                if !trimmed.is_empty() {
                    debug!(target: "agy_acp_stderr", "{trimmed}");
                }
            }
        });

        // Stdout JSON-RPC dispatcher task
        let rpc_map_reader = Arc::clone(&pending_rpc);
        let approvals_reader = Arc::clone(&pending_approvals);
        let event_tx_reader = self.event_tx.clone();
        let write_tx_reader = write_tx.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::with_capacity(64 * 1024, stdout).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let Ok(msg) = serde_json::from_str::<Value>(trimmed) else {
                    warn!("ignoring non-JSON line from agy acp");
                    continue;
                };

                // 1) Response to one of our outgoing JSON-RPC requests
                if msg.get("method").is_none()
                    && let Some(id_val) = msg.get("id").and_then(Value::as_u64)
                {
                    let sender = { rpc_map_reader.lock().await.remove(&id_val) };
                    if let Some(tx) = sender {
                        if let Some(err) = msg.get("error") {
                            let code = err.get("code").and_then(Value::as_i64).unwrap_or(-32000);
                            let message = err
                                .get("message")
                                .and_then(Value::as_str)
                                .unwrap_or("ACP error")
                                .to_string();
                            let detail = extract_error_detail(err);
                            let full = match detail {
                                Some(d) if d != message => format!("{message}: {d}"),
                                _ => message,
                            };
                            let _ = tx.send(Err(AdapterError::Rpc {
                                code,
                                message: full,
                            }));
                        } else {
                            let res = msg.get("result").cloned().unwrap_or(Value::Null);
                            let _ = tx.send(Ok(res));
                        }
                    }
                    continue;
                }

                // 2) Server-initiated JSON-RPC request (permission prompt / question)
                if let (Some(req_id), Some(method)) = (
                    msg.get("id").cloned(),
                    msg.get("method").and_then(Value::as_str),
                ) {
                    let params = msg.get("params").cloned().unwrap_or(Value::Null);
                    handle_server_request(
                        req_id,
                        method,
                        params,
                        &approvals_reader,
                        &event_tx_reader,
                        &write_tx_reader,
                    )
                    .await;
                    continue;
                }

                // 3) Server notification (`session/update`)
                if let Some(method) = msg.get("method").and_then(Value::as_str)
                    && method == "session/update"
                    && let Some(params) = msg.get("params")
                {
                    handle_session_update(params, &event_tx_reader).await;
                }
            }

            // Fail any in-flight RPCs if subprocess exits
            let mut remaining = rpc_map_reader.lock().await;
            for (_, tx) in remaining.drain() {
                let _ = tx.send(Err(AdapterError::Disconnected));
            }
            warn!("agy acp stdout closed");
        });

        // Perform ACP `initialize` handshake
        let init_id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let init_res = send_rpc_on(
            &write_tx,
            &pending_rpc,
            init_id,
            "initialize",
            json!({
                "protocolVersion": 1,
                "clientCapabilities": {
                    "elicitation": { "form": {} }
                },
                "clientInfo": {
                    "name": "gravity-hub",
                    "version": env!("CARGO_PKG_VERSION")
                }
            }),
            RPC_TIMEOUT,
        )
        .await?;

        let agent_version = init_res
            .pointer("/agentInfo/version")
            .and_then(Value::as_str)
            .map(ToString::to_string);
        info!("agy acp initialized (version={:?})", agent_version);

        *guard = Some(AcpProcessState {
            _child: child,
            write_tx: write_tx.clone(),
            pending_rpc: Arc::clone(&pending_rpc),
            pending_approvals,
            agent_version: agent_version.clone(),
        });

        Ok((write_tx, pending_rpc, agent_version))
    }

    async fn call_rpc(
        &self,
        method: &str,
        params: Value,
        timeout: Duration,
    ) -> Result<Value, AdapterError> {
        let (write_tx, pending_rpc, _) = self.ensure_running().await?;
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        send_rpc_on(&write_tx, &pending_rpc, id, method, params, timeout).await
    }

    async fn send_notification(&self, method: &str, params: Value) -> Result<(), AdapterError> {
        let (write_tx, _, _) = self.ensure_running().await?;
        let payload = json!({
            "jsonrpc": "2.0",
            "method": method,
            "params": params
        });
        write_tx
            .send(payload.to_string())
            .await
            .map_err(|_| AdapterError::Disconnected)
    }
}

#[async_trait]
impl AgentAdapter for AntigravityAcpAdapter {
    fn provider(&self) -> ProviderKind {
        ProviderKind::Antigravity
    }

    async fn version(&self) -> Option<String> {
        self.ensure_running().await.ok().and_then(|(_, _, v)| v)
    }

    async fn list_sessions(&self) -> Result<Vec<SessionSummary>, AdapterError> {
        let res = self
            .call_rpc("session/list", json!({}), RPC_TIMEOUT)
            .await?;
        let arr = res
            .get("sessions")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();

        let mut out = Vec::with_capacity(arr.len());
        for entry in arr {
            let Some(id) = entry.get("sessionId").and_then(Value::as_str) else {
                continue;
            };
            let title = entry
                .get("title")
                .and_then(Value::as_str)
                .unwrap_or("")
                .trim()
                .to_string();
            let raw_cwd = entry.get("cwd").and_then(Value::as_str).unwrap_or("");
            let updated_at = entry
                .get("updatedAt")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();

            let (project_path, project_key, project_name) = match normalize_workspace_path(raw_cwd)
            {
                Some(n) => (Some(n.display_path), n.group_key, n.project_name),
                None => (None, "__unassigned__".to_string(), "General".to_string()),
            };

            out.push(SessionSummary {
                id: id.to_string(),
                provider: ProviderKind::Antigravity,
                origin: SessionOrigin::AntigravityAcp,
                title: if title.is_empty() {
                    format!("Session {}", &id[..id.len().min(8)])
                } else {
                    title
                },
                preview: String::new(),
                project_path,
                project_key,
                project_name,
                status: gravity_protocol::RunStatus::Idle,
                step_count: 0,
                updated_at,
                model: None,
                mode: None,
                thought_level: None,
                context_used: None,
                context_limit: None,
                resumable: true,
                is_live_attached: false,
                has_background_tasks: false,
            });
        }
        Ok(out)
    }

    async fn create_session(&self, cwd: &Path) -> Result<SessionHandleInfo, AdapterError> {
        let res = self
            .call_rpc(
                "session/new",
                json!({
                    "cwd": cwd.to_string_lossy(),
                    "mcpServers": []
                }),
                RPC_TIMEOUT,
            )
            .await?;
        parse_session_handle_info(&res)
    }

    async fn resume_session(
        &self,
        session_id: &str,
        cwd: &Path,
    ) -> Result<SessionHandleInfo, AdapterError> {
        let res = self
            .call_rpc(
                "session/resume",
                json!({
                    "sessionId": session_id,
                    "cwd": cwd.to_string_lossy(),
                    "mcpServers": []
                }),
                RPC_TIMEOUT,
            )
            .await?;
        parse_session_handle_info(&res)
    }

    async fn send_prompt(
        &self,
        session_id: &str,
        text: &str,
        images: &[PromptImageAttachment],
    ) -> Result<(String, Option<TokenUsage>), AdapterError> {
        let mut blocks = Vec::with_capacity(1 + images.len());
        if !text.trim().is_empty() {
            blocks.push(json!({ "type": "text", "text": text }));
        }
        for img in images {
            blocks.push(json!({
                "type": "image",
                "mimeType": img.mime_type,
                "data": img.data_base64
            }));
        }
        if blocks.is_empty() {
            return Err(AdapterError::InvalidInput("empty prompt".into()));
        }

        // Prompts can run for several minutes on complex tool workflows.
        let res = self
            .call_rpc(
                "session/prompt",
                json!({
                    "sessionId": session_id,
                    "prompt": blocks
                }),
                Duration::from_hours(1),
            )
            .await?;

        let stop_reason = res
            .get("stopReason")
            .and_then(Value::as_str)
            .unwrap_or("end_turn")
            .to_string();

        let usage = res.get("usage").map(|u| TokenUsage {
            input_tokens: u.get("inputTokens").and_then(Value::as_u64).unwrap_or(0),
            output_tokens: u.get("outputTokens").and_then(Value::as_u64).unwrap_or(0),
            cached_read_tokens: u
                .get("cachedReadTokens")
                .and_then(Value::as_u64)
                .unwrap_or(0),
            thought_tokens: u.get("thoughtTokens").and_then(Value::as_u64).unwrap_or(0),
        });

        Ok((stop_reason, usage))
    }

    async fn cancel_turn(&self, session_id: &str) -> Result<(), AdapterError> {
        self.send_notification("session/cancel", json!({ "sessionId": session_id }))
            .await
    }

    async fn set_config_option(
        &self,
        session_id: &str,
        config_id: &str,
        value: &str,
    ) -> Result<Vec<ConfigOption>, AdapterError> {
        let res = self
            .call_rpc(
                "session/set_config_option",
                json!({
                    "sessionId": session_id,
                    "configId": config_id,
                    "value": value
                }),
                RPC_TIMEOUT,
            )
            .await?;
        Ok(parse_config_options(&res))
    }

    async fn respond_approval(
        &self,
        request_id: &str,
        option_id: Option<&str>,
        cancelled: bool,
    ) -> Result<(), AdapterError> {
        let (write_tx, pending) = {
            let guard = self.process.lock().await;
            let state = guard.as_ref().ok_or(AdapterError::Disconnected)?;
            let pending = state.pending_approvals.lock().await.remove(request_id);
            (state.write_tx.clone(), pending)
        };

        let Some(pending) = pending else {
            return Err(AdapterError::InvalidInput(format!(
                "unknown or already-resolved approval request: {request_id}"
            )));
        };

        let outcome = if cancelled || option_id.is_none() {
            json!({ "outcome": "cancelled" })
        } else {
            let chosen = option_id.unwrap_or_default();
            if pending.is_question
                && !pending.valid_option_ids.is_empty()
                && !pending.valid_option_ids.iter().any(|v| v == chosen)
            {
                return Err(AdapterError::InvalidInput(
                    "invalid question optionId".into(),
                ));
            }
            json!({ "outcome": "selected", "optionId": chosen })
        };

        let response = json!({
            "jsonrpc": "2.0",
            "id": pending.rpc_id,
            "result": { "outcome": outcome }
        });
        write_tx
            .send(response.to_string())
            .await
            .map_err(|_| AdapterError::Disconnected)
    }
}

async fn send_rpc_on(
    write_tx: &mpsc::Sender<String>,
    pending_rpc: &PendingRpcMap,
    id: u64,
    method: &str,
    params: Value,
    timeout: Duration,
) -> Result<Value, AdapterError> {
    let (tx, rx) = oneshot::channel();
    {
        pending_rpc.lock().await.insert(id, tx);
    }

    let request = json!({
        "jsonrpc": "2.0",
        "id": id,
        "method": method,
        "params": params
    });

    if write_tx.send(request.to_string()).await.is_err() {
        pending_rpc.lock().await.remove(&id);
        return Err(AdapterError::Disconnected);
    }

    match tokio::time::timeout(timeout, rx).await {
        Ok(Ok(res)) => res,
        Ok(Err(_)) => Err(AdapterError::Disconnected),
        Err(_) => {
            pending_rpc.lock().await.remove(&id);
            Err(AdapterError::Timeout(method.to_string()))
        }
    }
}

async fn handle_server_request(
    rpc_id: Value,
    method: &str,
    params: Value,
    approvals: &Arc<Mutex<HashMap<String, PendingApproval>>>,
    event_tx: &mpsc::Sender<AdapterEvent>,
    write_tx: &mpsc::Sender<String>,
) {
    if method == "session/request_permission" {
        let session_id = params
            .get("sessionId")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let tool_call = params.get("toolCall").cloned().unwrap_or(Value::Null);
        let tool_call_id = tool_call
            .get("toolCallId")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let title = tool_call
            .get("title")
            .and_then(Value::as_str)
            .unwrap_or("Permission requested")
            .to_string();
        let command = tool_call
            .get("rawInput")
            .and_then(|v| {
                v.get("CommandLine")
                    .or_else(|| v.get("command_line"))
                    .or_else(|| v.get("commandLine"))
                    .or_else(|| v.get("command"))
            })
            .and_then(Value::as_str)
            .map(ToString::to_string);
        let is_question = tool_call_id.starts_with("interaction_");

        let mut options = Vec::new();
        let mut valid_ids = Vec::new();
        if let Some(arr) = params.get("options").and_then(Value::as_array) {
            for opt in arr {
                let Some(option_id) = opt.get("optionId").and_then(Value::as_str) else {
                    continue;
                };
                let label = opt
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or(option_id)
                    .to_string();
                let kind = opt
                    .get("kind")
                    .and_then(Value::as_str)
                    .map(ToString::to_string);
                let warning = opt
                    .pointer("/_meta/agy.security.warning/message")
                    .or_else(|| opt.pointer("/_meta/agy.security.warning/title"))
                    .and_then(Value::as_str)
                    .map(ToString::to_string);
                valid_ids.push(option_id.to_string());
                options.push(ApprovalOption {
                    option_id: option_id.to_string(),
                    label,
                    kind,
                    warning,
                });
            }
        }

        let request_id = Uuid::new_v4().to_string();
        approvals.lock().await.insert(
            request_id.clone(),
            PendingApproval {
                rpc_id,
                is_question,
                valid_option_ids: valid_ids,
            },
        );

        let approval = ApprovalRequest {
            request_id,
            session_id,
            tool_call_id,
            title,
            command,
            is_question,
            options,
            created_at: Utc::now().to_rfc3339(),
        };
        let _ = event_tx
            .send(AdapterEvent::ApprovalRequested(approval))
            .await;
        return;
    }

    // Unsupported server request -> respond cleanly with JSON-RPC method-not-found
    let reply = json!({
        "jsonrpc": "2.0",
        "id": rpc_id,
        "error": { "code": -32601, "message": format!("Unsupported client method: {method}") }
    });
    let _ = write_tx.send(reply.to_string()).await;
}

async fn handle_session_update(params: &Value, event_tx: &mpsc::Sender<AdapterEvent>) {
    let Some(session_id) = params.get("sessionId").and_then(Value::as_str) else {
        return;
    };
    let Some(update) = params.get("update") else {
        return;
    };
    let Some(kind) = update.get("sessionUpdate").and_then(Value::as_str) else {
        return;
    };

    let sid = session_id.to_string();
    match kind {
        "agent_message_chunk" => {
            if let Some(text) = update.pointer("/content/text").and_then(Value::as_str) {
                let _ = event_tx
                    .send(AdapterEvent::AssistantDelta {
                        session_id: sid,
                        text: text.to_string(),
                        is_thought: false,
                    })
                    .await;
            }
        }
        "agent_thought_chunk" => {
            if let Some(text) = update.pointer("/content/text").and_then(Value::as_str) {
                let _ = event_tx
                    .send(AdapterEvent::AssistantDelta {
                        session_id: sid,
                        text: text.to_string(),
                        is_thought: true,
                    })
                    .await;
            }
        }
        "tool_call" | "tool_call_update" => {
            let id = update
                .get("toolCallId")
                .and_then(Value::as_str)
                .unwrap_or("tool")
                .to_string();
            let title = update
                .get("title")
                .and_then(Value::as_str)
                .map(ToString::to_string);
            let tool_kind = update
                .get("kind")
                .and_then(Value::as_str)
                .map(ToString::to_string);
            let status = update
                .get("status")
                .and_then(Value::as_str)
                .map(ToString::to_string);
            let name = if tool_kind.as_deref() == Some("execute") {
                "execute".to_string()
            } else {
                title
                    .clone()
                    .or_else(|| tool_kind.clone())
                    .unwrap_or_else(|| "tool".to_string())
            };
            let input = update.get("rawInput").cloned();
            let output = update.get("rawOutput").cloned();
            let _ = event_tx
                .send(AdapterEvent::ToolCallUpdated {
                    session_id: sid,
                    tool: ToolCallInfo {
                        id,
                        name,
                        title,
                        kind: tool_kind,
                        status,
                        input,
                        output,
                        diff_stats: None,
                    },
                })
                .await;
        }
        "usage_update" => {
            let used = update.get("used").and_then(Value::as_u64).unwrap_or(0);
            let limit = update.get("size").and_then(Value::as_u64).unwrap_or(0);
            let _ = event_tx
                .send(AdapterEvent::UsageUpdated {
                    session_id: sid,
                    used,
                    limit,
                })
                .await;
        }
        "session_info_update" => {
            if let Some(title) = update.get("title").and_then(Value::as_str) {
                let _ = event_tx
                    .send(AdapterEvent::TitleUpdated {
                        session_id: sid,
                        title: title.to_string(),
                    })
                    .await;
            }
        }
        "available_commands_update" => {
            let mut commands = Vec::new();
            if let Some(arr) = update.get("availableCommands").and_then(Value::as_array) {
                for item in arr {
                    let Some(name) = item.get("name").and_then(Value::as_str) else {
                        continue;
                    };
                    if name == "logout" {
                        continue;
                    }
                    let description = item
                        .get("description")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    commands.push(SlashCommandInfo {
                        name: name.to_string(),
                        description,
                    });
                }
            }
            let _ = event_tx
                .send(AdapterEvent::SlashCommandsUpdated {
                    session_id: sid,
                    commands,
                })
                .await;
        }
        "config_option_update" => {
            let options = parse_config_options(update);
            if !options.is_empty() {
                let _ = event_tx
                    .send(AdapterEvent::ConfigOptionsUpdated {
                        session_id: sid,
                        options,
                    })
                    .await;
            }
        }
        _ => {}
    }
}

fn parse_session_handle_info(res: &Value) -> Result<SessionHandleInfo, AdapterError> {
    let session_id = res
        .get("sessionId")
        .and_then(Value::as_str)
        .ok_or_else(|| AdapterError::Protocol("missing sessionId in ACP response".into()))?
        .to_string();
    let config_options = parse_config_options(res);
    Ok(SessionHandleInfo {
        session_id,
        config_options,
    })
}

pub fn parse_config_options(val: &Value) -> Vec<ConfigOption> {
    let Some(arr) = val.get("configOptions").and_then(Value::as_array) else {
        return Vec::new();
    };
    let mut out = Vec::with_capacity(arr.len());
    for item in arr {
        let Some(id) = item.get("id").and_then(Value::as_str) else {
            continue;
        };
        let name = item
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or(id)
            .to_string();
        let category = item
            .get("category")
            .and_then(Value::as_str)
            .unwrap_or(id)
            .to_string();
        let current_value = item
            .get("currentValue")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let mut options = Vec::new();
        if let Some(choices) = item.get("options").and_then(Value::as_array) {
            for choice in choices {
                let Some(value) = choice.get("value").and_then(Value::as_str) else {
                    continue;
                };
                let label = choice
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or(value)
                    .to_string();
                let description = choice
                    .get("description")
                    .and_then(Value::as_str)
                    .map(ToString::to_string);
                options.push(ConfigChoice {
                    value: value.to_string(),
                    name: label,
                    description,
                });
            }
        }
        out.push(ConfigOption {
            id: id.to_string(),
            name,
            category,
            current_value,
            options,
        });
    }
    out
}

fn extract_error_detail(err: &Value) -> Option<String> {
    if let Some(s) = err.get("data").and_then(Value::as_str) {
        return Some(s.to_string());
    }
    err.pointer("/data/details")
        .or_else(|| err.pointer("/data/message"))
        .and_then(Value::as_str)
        .map(ToString::to_string)
}
