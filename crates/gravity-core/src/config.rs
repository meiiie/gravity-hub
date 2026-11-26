use std::path::PathBuf;

use gravity_protocol::{
    ApprovalOption, ApprovalRequest, ConfigChoice, ConfigOption, NormalizedWorkspace,
    normalize_workspace_path,
};
use gravity_vault::{VaultRoots, ensure_cli_project_dir};

use crate::CoreError;

pub(crate) fn compute_summaries_db_signature(roots: &VaultRoots) -> [(u64, u128); 4] {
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

pub(crate) fn is_placeholder_title(title: &str) -> bool {
    let t = title.trim();
    t.is_empty() || t.starts_with("Session ") || t.starts_with("Conversation ")
}

pub(crate) fn resolve_workspace_dir(raw_cwd: &str) -> Result<PathBuf, CoreError> {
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

pub(crate) fn resolve_session_workspace(
    raw_cwd: &str,
) -> Result<(PathBuf, NormalizedWorkspace), CoreError> {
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

/// Complete fallback catalog mirroring `agy acp 1.5.17` until live ACP options arrive.
pub(crate) fn fallback_config_options(default_mode: &str) -> Vec<ConfigOption> {
    let mode_val = if default_mode.trim().is_empty() {
        "turbo"
    } else {
        default_mode
    };
    vec![
        ConfigOption {
            id: "model".to_string(),
            name: "Model".to_string(),
            category: "model".to_string(),
            current_value: "gemini-4-neon".to_string(),
            options: vec![
                ConfigChoice { value: "gemini-4-neon".into(), name: "Gemini 4 Neon".into(), description: None },
                ConfigChoice { value: "gemini-4-carbon".into(), name: "Gemini 4 Carbon".into(), description: None },
                ConfigChoice { value: "gemini-4-argon".into(), name: "Gemini 4 Argon".into(), description: None },
                ConfigChoice { value: "gemini-4-hydrogen".into(), name: "Gemini 4 Hydrogen".into(), description: None },
                ConfigChoice { value: "gemini-pro-orchestrator-neon".into(), name: "Orchestrator (Neon)".into(), description: None },
                ConfigChoice { value: "gemini-pro-orchestrator".into(), name: "Orchestrator (Carbon)".into(), description: None },
                ConfigChoice { value: "gemini-pro-orchestrator-argon".into(), name: "Orchestrator (Argon)".into(), description: None },
                ConfigChoice { value: "gemini-3.8-flash".into(), name: "Gemini 3.8 Flash".into(), description: None },
                ConfigChoice { value: "claude-sonnet-4-6".into(), name: "Claude Sonnet 4.6 (Thinking)".into(), description: None },
                ConfigChoice { value: "claude-opus-4-6-thinking".into(), name: "Claude Opus 4.6 (Thinking)".into(), description: None },
                ConfigChoice { value: "gpt-oss-120b-medium".into(), name: "GPT-OSS 120B (Medium)".into(), description: None },
            ],
        },
        ConfigOption {
            id: "thought_level".to_string(),
            name: "Thinking Level".to_string(),
            category: "thought_level".to_string(),
            current_value: "high".to_string(),
            options: vec![
                ConfigChoice { value: "low".into(), name: "Low".into(), description: None },
                ConfigChoice { value: "medium".into(), name: "Medium".into(), description: None },
                ConfigChoice { value: "high".into(), name: "High".into(), description: None },
                ConfigChoice { value: "xhigh".into(), name: "Extra High".into(), description: None },
            ],
        },
        ConfigOption {
            id: "mode".to_string(),
            name: "Mode".to_string(),
            category: "mode".to_string(),
            current_value: mode_val.to_string(),
            options: vec![
                ConfigChoice {
                    value: "request-review".into(),
                    name: "Request Review".into(),
                    description: Some("Every command requires approval.".into()),
                },
                ConfigChoice {
                    value: "default".into(),
                    name: "Default".into(),
                    description: Some("Ask before edits and commands, per your permission settings.".into()),
                },
                ConfigChoice {
                    value: "accept-edits".into(),
                    name: "Accept edits".into(),
                    description: Some("Approve file edits in the workspace without asking.".into()),
                },
                ConfigChoice {
                    value: "auto".into(),
                    name: "Auto".into(),
                    description: Some("Approve edits and safe commands; ask before irreversible actions.".into()),
                },
                ConfigChoice {
                    value: "plan".into(),
                    name: "Plan".into(),
                    description: Some("Plan carefully before executing a task.".into()),
                },
                ConfigChoice {
                    value: "turbo".into(),
                    name: "Turbo".into(),
                    description: Some("Run all commands without restrictions.".into()),
                },
            ],
        },
    ]
}

/// Maps a raw Antigravity transcript model identifier (e.g. `gemini-4-neon-xhigh`,
/// `gemini-4-hydrogen-tiered-high`, `gpt-oss-120b-medium`) into its canonical
/// `(acp_model_id, thought_level)` pair.
pub(crate) fn parse_transcript_model(raw: &str) -> (Option<&'static str>, Option<&'static str>) {
    let lower = raw.trim().to_ascii_lowercase();
    if lower.is_empty() {
        return (None, None);
    }

    // Fixed-effort / non-tiered models first so suffixes like `-medium` aren't misread as effort.
    if lower.starts_with("gpt-oss-120b") {
        return (Some("gpt-oss-120b-medium"), None);
    }
    if lower.starts_with("claude-opus-4-6") || lower.starts_with("claude-opus-4.6") {
        return (Some("claude-opus-4-6-thinking"), None);
    }
    if lower.starts_with("claude-sonnet-4-6") || lower.starts_with("claude-sonnet-4.6") {
        return (Some("claude-sonnet-4-6"), None);
    }

    let effort = if lower.ends_with("-xhigh")
        || lower.contains("extra-high")
        || lower.contains("extra_high")
    {
        Some("xhigh")
    } else if lower.ends_with("-high") {
        Some("high")
    } else if lower.ends_with("-medium") {
        Some("medium")
    } else if lower.ends_with("-low") {
        Some("low")
    } else {
        None
    };

    let model = if lower.starts_with("gemini-pro-orchestrator-neon") {
        Some("gemini-pro-orchestrator-neon")
    } else if lower.starts_with("gemini-pro-orchestrator-argon") {
        Some("gemini-pro-orchestrator-argon")
    } else if lower.starts_with("gemini-pro-orchestrator") {
        Some("gemini-pro-orchestrator")
    } else if lower.starts_with("gemini-4-neon") {
        Some("gemini-4-neon")
    } else if lower.starts_with("gemini-4-carbon") {
        Some("gemini-4-carbon")
    } else if lower.starts_with("gemini-4-argon") {
        Some("gemini-4-argon")
    } else if lower.starts_with("gemini-4-hydrogen") {
        Some("gemini-4-hydrogen")
    } else if lower.starts_with("gemini-3.8-flash") || lower.starts_with("gemini-3-8-flash") {
        Some("gemini-3.8-flash")
    } else {
        None
    };

    (model, effort)
}

pub(crate) fn augment_config_options(
    options: &[ConfigOption],
    custom_mode: Option<&str>,
    inferred_model: Option<&str>,
    inferred_thought_level: Option<&str>,
) -> Vec<ConfigOption> {
    options
        .iter()
        .map(|opt| {
            if opt.id == "model" {
                let mut cloned = opt.clone();
                if let Some(m) = inferred_model
                    && cloned.options.iter().any(|c| c.value == m)
                {
                    cloned.current_value = m.to_string();
                }
                return cloned;
            }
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

pub(crate) fn select_turbo_allow_option(approval: &ApprovalRequest) -> Option<&ApprovalOption> {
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

pub(crate) fn extract_selected_options(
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_transcript_model_and_effort_variants() {
        assert_eq!(
            parse_transcript_model("gemini-4-neon-xhigh"),
            (Some("gemini-4-neon"), Some("xhigh"))
        );
        assert_eq!(
            parse_transcript_model("gemini-4-neon-low"),
            (Some("gemini-4-neon"), Some("low"))
        );
        assert_eq!(
            parse_transcript_model("gemini-4-hydrogen-tiered-high"),
            (Some("gemini-4-hydrogen"), Some("high"))
        );
        assert_eq!(
            parse_transcript_model("gemini-4-argon-medium"),
            (Some("gemini-4-argon"), Some("medium"))
        );
        assert_eq!(
            parse_transcript_model("claude-opus-4-6-thinking"),
            (Some("claude-opus-4-6-thinking"), None)
        );
        assert_eq!(
            parse_transcript_model("gpt-oss-120b-medium"),
            (Some("gpt-oss-120b-medium"), None)
        );
    }

    #[test]
    fn augments_model_mode_and_thought_level_labels() {
        let base = fallback_config_options("auto");
        let augmented = augment_config_options(&base, Some("turbo"), Some("gemini-4-carbon"), Some("low"));
        assert_eq!(augmented[0].current_value, "gemini-4-carbon");
        assert_eq!(augmented[1].current_value, "low");
        assert_eq!(augmented[2].current_value, "turbo");
        assert!(augmented[2].options.iter().any(|o| o.value == "request-review"));
        assert!(augmented[2].options.iter().any(|o| o.value == "turbo"));
    }
}
