use chrono::Utc;
use gravity_protocol::{
    AccountTierInfo, ApprovalOption, ApprovalRequest, AvailableModelInfo, ConfigChoice,
    ConfigOption, ProviderKind, RunStatus, SessionOrigin, SessionSummary, SlashCommandInfo,
    TokenUsage, ToolCallInfo, normalize_workspace_path,
};
use serde_json::Value;

use crate::{AdapterError, AdapterEvent, SessionHandleInfo};

pub(crate) struct ParsedPermissionRequest {
    pub(crate) approval: ApprovalRequest,
    pub(crate) is_question: bool,
    pub(crate) valid_option_ids: Vec<String>,
}

pub(crate) fn parse_session_list(res: &Value) -> Vec<SessionSummary> {
    let Some(arr) = res.get("sessions").and_then(Value::as_array) else {
        return Vec::new();
    };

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

        let (project_path, project_key, project_name) = match normalize_workspace_path(raw_cwd) {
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
            status: RunStatus::Idle,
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
            background_tasks: Vec::new(),
            account_id: None,
            account_label: None,
            worktree_path: None,
            worktree_branch: None,
            parent_session_id: None,
            role_label: None,
            is_butler: false,
        });
    }
    out
}

pub(crate) fn parse_prompt_result(res: &Value) -> (String, Option<TokenUsage>) {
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

    (stop_reason, usage)
}

pub(crate) fn parse_permission_request(
    params: &Value,
    request_id: String,
) -> ParsedPermissionRequest {
    let session_id = params
        .get("sessionId")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let tool_call = params.get("toolCall").unwrap_or(&Value::Null);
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

    ParsedPermissionRequest {
        approval: ApprovalRequest {
            request_id,
            session_id,
            tool_call_id,
            title,
            command,
            is_question,
            options,
            created_at: Utc::now().to_rfc3339(),
        },
        is_question,
        valid_option_ids: valid_ids,
    }
}

pub(crate) fn parse_session_update(params: &Value) -> Option<AdapterEvent> {
    let session_id = params.get("sessionId").and_then(Value::as_str)?;
    let update = params.get("update")?;
    let kind = update.get("sessionUpdate").and_then(Value::as_str)?;

    let sid = session_id.to_string();
    match kind {
        "agent_message_chunk" => {
            update
                .pointer("/content/text")
                .and_then(Value::as_str)
                .map(|text| AdapterEvent::AssistantDelta {
                    session_id: sid,
                    text: text.to_string(),
                    is_thought: false,
                })
        }
        "agent_thought_chunk" => {
            update
                .pointer("/content/text")
                .and_then(Value::as_str)
                .map(|text| AdapterEvent::AssistantDelta {
                    session_id: sid,
                    text: text.to_string(),
                    is_thought: true,
                })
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
            Some(AdapterEvent::ToolCallUpdated {
                session_id: sid,
                tool: ToolCallInfo {
                    id,
                    name,
                    title,
                    kind: tool_kind,
                    status,
                    input: update.get("rawInput").cloned(),
                    output: update.get("rawOutput").cloned(),
                    diff_stats: None,
                },
            })
        }
        "usage_update" => Some(AdapterEvent::UsageUpdated {
            session_id: sid,
            used: update.get("used").and_then(Value::as_u64).unwrap_or(0),
            limit: update.get("size").and_then(Value::as_u64).unwrap_or(0),
        }),
        "session_info_update" => {
            update
                .get("title")
                .and_then(Value::as_str)
                .map(|title| AdapterEvent::TitleUpdated {
                    session_id: sid,
                    title: title.to_string(),
                })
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
            Some(AdapterEvent::SlashCommandsUpdated {
                session_id: sid,
                commands,
            })
        }
        "config_option_update" => {
            let options = parse_config_options(update);
            (!options.is_empty()).then_some(AdapterEvent::ConfigOptionsUpdated {
                session_id: sid,
                options,
            })
        }
        _ => None,
    }
}

pub(crate) fn parse_session_handle_info(res: &Value) -> Result<SessionHandleInfo, AdapterError> {
    let session_id = res
        .get("sessionId")
        .and_then(Value::as_str)
        .ok_or_else(|| AdapterError::Protocol("missing sessionId in ACP response".into()))?
        .to_string();
    let config_options = parse_config_options(res);
    let available_models = parse_available_models(res);
    let account_tier = parse_account_tier(res);
    Ok(SessionHandleInfo {
        session_id,
        config_options,
        available_models,
        account_tier,
    })
}

pub(crate) fn parse_available_models(val: &Value) -> Vec<AvailableModelInfo> {
    let Some(arr) = val
        .pointer("/models/availableModels")
        .and_then(Value::as_array)
    else {
        return Vec::new();
    };
    let mut out = Vec::with_capacity(arr.len());
    for item in arr {
        let Some(model_id) = item.get("modelId").and_then(Value::as_str) else {
            continue;
        };
        let name = item
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or(model_id)
            .to_string();
        out.push(AvailableModelInfo {
            model_id: model_id.to_string(),
            name,
        });
    }
    out
}

pub(crate) fn parse_account_tier(val: &Value) -> Option<AccountTierInfo> {
    let tier = val.pointer("/_meta/antigravity/tier")?;
    let id = tier.get("id").and_then(Value::as_str)?.trim();
    let name = tier.get("name").and_then(Value::as_str)?.trim();
    if id.is_empty() && name.is_empty() {
        return None;
    }
    let upgrade_uri = tier
        .get("upgradeUri")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string);
    Some(AccountTierInfo {
        id: id.to_string(),
        name: if name.is_empty() {
            id.to_string()
        } else {
            name.to_string()
        },
        upgrade_uri,
    })
}

/// Parses TSV stdout emitted by `agy models` (`<modelId>\t<Display Name>`).
pub(crate) fn parse_cli_models_tsv(stdout: &str) -> Vec<AvailableModelInfo> {
    let mut out = Vec::new();
    for line in stdout.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || !trimmed.contains('\t') {
            continue;
        }
        if let Some((id, name)) = trimmed.split_once('\t') {
            let id = id.trim();
            let name = name.trim();
            if !id.is_empty() && !name.is_empty() {
                out.push(AvailableModelInfo {
                    model_id: id.to_string(),
                    name: name.to_string(),
                });
            }
        }
    }
    out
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

pub(crate) fn extract_error_detail(err: &Value) -> Option<String> {
    if let Some(s) = err.get("data").and_then(Value::as_str) {
        return Some(s.to_string());
    }
    err.pointer("/data/details")
        .or_else(|| err.pointer("/data/message"))
        .and_then(Value::as_str)
        .map(ToString::to_string)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn decodes_streaming_delta_and_usage_updates() {
        let delta = parse_session_update(&json!({
            "sessionId": "s-1",
            "update": { "sessionUpdate": "agent_message_chunk", "content": { "text": "hello" } }
        }));
        assert!(matches!(
            delta,
            Some(AdapterEvent::AssistantDelta { ref session_id, ref text, is_thought: false })
                if session_id == "s-1" && text == "hello"
        ));

        let usage = parse_session_update(&json!({
            "sessionId": "s-1",
            "update": { "sessionUpdate": "usage_update", "used": 1200, "size": 100_000 }
        }));
        assert!(matches!(
            usage,
            Some(AdapterEvent::UsageUpdated {
                used: 1200,
                limit: 100_000,
                ..
            })
        ));
    }

    #[test]
    fn decodes_permission_request_with_warning_and_command() {
        let parsed = parse_permission_request(
            &json!({
                "sessionId": "s-9",
                "toolCall": {
                    "toolCallId": "tc-1",
                    "title": "Run shell",
                    "rawInput": { "CommandLine": "cargo test" }
                },
                "options": [{
                    "optionId": "allow_once",
                    "name": "Allow once",
                    "kind": "allow_once",
                    "_meta": { "agy.security.warning": { "message": "Runs locally" } }
                }]
            }),
            "req-1".into(),
        );
        assert!(!parsed.is_question);
        assert_eq!(parsed.approval.command.as_deref(), Some("cargo test"));
        assert_eq!(
            parsed.approval.options[0].warning.as_deref(),
            Some("Runs locally")
        );
        assert_eq!(parsed.valid_option_ids, vec!["allow_once"]);
    }

    #[test]
    fn filters_logout_from_available_slash_commands() {
        let ev = parse_session_update(&json!({
            "sessionId": "s-2",
            "update": {
                "sessionUpdate": "available_commands_update",
                "availableCommands": [
                    { "name": "logout", "description": "Sign out" },
                    { "name": "plan", "description": "Plan carefully" }
                ]
            }
        }));
        match ev {
            Some(AdapterEvent::SlashCommandsUpdated { commands, .. }) => {
                assert_eq!(commands.len(), 1);
                assert_eq!(commands[0].name, "plan");
            }
            other => panic!("unexpected event: {other:?}"),
        }
    }
}
