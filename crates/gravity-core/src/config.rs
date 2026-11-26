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

pub(crate) fn infer_thought_level_from_model(model: &str) -> Option<&'static str> {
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

pub(crate) fn augment_config_options(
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
    fn infers_thought_level_variants_from_model_name() {
        assert_eq!(infer_thought_level_from_model("gemini-4-neon-xhigh"), Some("xhigh"));
        assert_eq!(infer_thought_level_from_model("gemini-4-neon-high"), Some("high"));
        assert_eq!(infer_thought_level_from_model("gemini-4-neon-medium"), Some("medium"));
        assert_eq!(infer_thought_level_from_model("gemini-4-neon-low"), Some("low"));
        assert_eq!(infer_thought_level_from_model("gemini-4-neon"), None);
    }

    #[test]
    fn augments_mode_and_thought_level_labels() {
        let opts = vec![
            ConfigOption {
                id: "thought_level".into(),
                name: "Thinking".into(),
                category: "thought_level".into(),
                current_value: "high".into(),
                options: vec![
                    ConfigChoice { value: "high".into(), name: "High".into(), description: None },
                    ConfigChoice { value: "xhigh".into(), name: "Extra".into(), description: None },
                ],
            },
            ConfigOption {
                id: "mode".into(),
                name: "Permissions".into(),
                category: "mode".into(),
                current_value: "auto".into(),
                options: vec![ConfigChoice {
                    value: "auto".into(),
                    name: "Auto".into(),
                    description: None,
                }],
            },
        ];

        let augmented = augment_config_options(&opts, Some("turbo"), Some("xhigh"));
        assert_eq!(augmented[0].current_value, "xhigh");
        assert_eq!(augmented[0].options[1].name, "Extra High");
        assert_eq!(augmented[1].current_value, "turbo");
        assert!(augmented[1].options.iter().any(|o| o.value == "request-review"));
        assert!(augmented[1].options.iter().any(|o| o.value == "turbo"));
    }
}
