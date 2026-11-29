use std::path::PathBuf;

use gravity_protocol::{
    ApprovalOption, ApprovalRequest, AvailableModelInfo, ConfigChoice, ConfigOption,
    NormalizedWorkspace, normalize_workspace_path,
};
use gravity_vault::{VaultRoots, ensure_cli_project_dir};

use crate::CoreError;

const EFFORT_SUFFIXES: [(&str, &str); 4] = [
    ("-xhigh", "xhigh"),
    ("-high", "high"),
    ("-medium", "medium"),
    ("-low", "low"),
];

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

fn strip_effort_display_suffix(name: &str) -> String {
    for suffix in [
        " (XHigh)",
        " (Extra High)",
        " (High)",
        " (Medium)",
        " (Low)",
    ] {
        if let Some(stripped) = name.strip_suffix(suffix) {
            return stripped.trim().to_string();
        }
    }
    name.trim().to_string()
}

fn strip_effort_id_suffix(model_id: &str) -> (&str, Option<&'static str>) {
    for (suffix, level) in EFFORT_SUFFIXES {
        if let Some(base) = model_id.strip_suffix(suffix) {
            return (base, Some(level));
        }
    }
    (model_id, None)
}

/// Builds live `ConfigOption` entries dynamically from the signed-in account's `availableModels`
/// returned by `agy models` or ACP — zero hardcoded model IDs.
pub(crate) fn build_config_options_from_available_models(
    available: &[AvailableModelInfo],
    default_mode: &str,
) -> Vec<ConfigOption> {
    if available.is_empty() {
        return Vec::new();
    }

    // Count how many distinct effort variants share each stripped base ID.
    // A model with only 1 entry (e.g. `gpt-oss-120b-medium`) keeps its exact ID intact!
    let mut base_counts: std::collections::HashMap<String, usize> =
        std::collections::HashMap::new();
    for m in available {
        let (base, effort) = strip_effort_id_suffix(&m.model_id);
        if effort.is_some() {
            *base_counts.entry(base.to_string()).or_insert(0) += 1;
        }
    }

    let mut model_choices: Vec<ConfigChoice> = Vec::new();
    let mut seen_models: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut seen_efforts: std::collections::HashSet<&'static str> =
        std::collections::HashSet::new();
    let mut first_effort: Option<&'static str> = None;

    for m in available {
        let (base, effort) = strip_effort_id_suffix(&m.model_id);
        let is_multi_effort = effort.is_some() && base_counts.get(base).copied().unwrap_or(0) >= 2;
        let (canonical_id, display_name) = if is_multi_effort {
            if let Some(lv) = effort {
                seen_efforts.insert(lv);
                if first_effort.is_none() {
                    first_effort = Some(lv);
                }
            }
            (base.to_string(), strip_effort_display_suffix(&m.name))
        } else {
            (m.model_id.clone(), m.name.clone())
        };

        if seen_models.insert(canonical_id.clone()) {
            model_choices.push(ConfigChoice {
                value: canonical_id,
                name: display_name,
                description: None,
            });
        }
    }

    let current_model = model_choices
        .first()
        .map_or_else(String::new, |c| c.value.clone());

    let mut out = vec![ConfigOption {
        id: "model".to_string(),
        name: "Model".to_string(),
        category: "model".to_string(),
        current_value: current_model,
        options: model_choices,
    }];

    if !seen_efforts.is_empty() {
        let effort_choices: Vec<ConfigChoice> = [
            ("low", "Low"),
            ("medium", "Medium"),
            ("high", "High"),
            ("xhigh", "Extra High"),
        ]
        .into_iter()
        .filter(|(val, _)| seen_efforts.contains(val))
        .map(|(val, label)| ConfigChoice {
            value: val.to_string(),
            name: label.to_string(),
            description: None,
        })
        .collect();
        out.push(ConfigOption {
            id: "thought_level".to_string(),
            name: "Thinking Level".to_string(),
            category: "thought_level".to_string(),
            current_value: first_effort.unwrap_or("high").to_string(),
            options: effort_choices,
        });
    }

    let mode_val = if default_mode.trim().is_empty() {
        "turbo"
    } else {
        default_mode
    };
    out.push(ConfigOption {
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
                description: Some(
                    "Ask before edits and commands, per your permission settings.".into(),
                ),
            },
            ConfigChoice {
                value: "accept-edits".into(),
                name: "Accept edits".into(),
                description: Some("Approve file edits in the workspace without asking.".into()),
            },
            ConfigChoice {
                value: "auto".into(),
                name: "Auto".into(),
                description: Some(
                    "Approve edits and safe commands; ask before irreversible actions.".into(),
                ),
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
    });

    out
}

/// Dynamically resolves ANY raw transcript model identifier (e.g. `gemini-4-neon-xhigh`,
/// `gemini-4-hydrogen-tiered-high`, `gpt-oss-120b-medium`, or future models) against the
/// signed-in account's live `model` `ConfigOption` choices — zero hardcoded model lists.
pub(crate) fn parse_transcript_model_against(
    raw: &str,
    options: &[ConfigOption],
) -> (Option<String>, Option<&'static str>) {
    let lower = raw.trim().to_ascii_lowercase();
    if lower.is_empty() {
        return (None, None);
    }

    let model_choices = options
        .iter()
        .find(|o| o.id == "model")
        .map_or(&[][..], |o| o.options.as_slice());

    // 1. Exact match first (handles fixed-effort IDs like `gpt-oss-120b-medium`, `claude-opus-4-6-thinking`).
    if let Some(exact) = model_choices
        .iter()
        .find(|c| c.value.eq_ignore_ascii_case(&lower))
    {
        return (Some(exact.value.clone()), None);
    }

    // 2. Extract effort suffix (`-tiered-high`, `-xhigh`, `-high`, `-medium`, `-low`).
    let mut effort: Option<&'static str> = None;
    let mut stripped = lower.as_str();
    for (suffix, lv) in [
        ("-tiered-xhigh", "xhigh"),
        ("-tiered-high", "high"),
        ("-tiered-medium", "medium"),
        ("-tiered-low", "low"),
        ("-xhigh", "xhigh"),
        ("-high", "high"),
        ("-medium", "medium"),
        ("-low", "low"),
    ] {
        if let Some(rest) = stripped.strip_suffix(suffix) {
            stripped = rest;
            effort = Some(lv);
            break;
        }
    }

    if let Some(matched) = model_choices
        .iter()
        .find(|c| c.value.eq_ignore_ascii_case(stripped))
    {
        return (Some(matched.value.clone()), effort);
    }

    // 3. Longest prefix match across the account's live model choices.
    let best_prefix = model_choices
        .iter()
        .filter(|c| lower.starts_with(&c.value.to_ascii_lowercase()))
        .max_by_key(|c| c.value.len())
        .map(|c| c.value.clone());

    (best_prefix, effort)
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
    fn builds_dynamic_config_options_from_live_available_models() {
        let sample = vec![
            AvailableModelInfo {
                model_id: "gemini-5-nova-high".into(),
                name: "Gemini 5 Nova (High)".into(),
            },
            AvailableModelInfo {
                model_id: "gemini-5-nova-xhigh".into(),
                name: "Gemini 5 Nova (XHigh)".into(),
            },
            AvailableModelInfo {
                model_id: "gemini-5-nova-low".into(),
                name: "Gemini 5 Nova (Low)".into(),
            },
            AvailableModelInfo {
                model_id: "gpt-oss-120b-medium".into(),
                name: "GPT-OSS 120B (Medium)".into(),
            },
        ];
        let opts = build_config_options_from_available_models(&sample, "turbo");
        assert_eq!(opts.len(), 3);
        assert_eq!(opts[0].options.len(), 2);
        assert_eq!(opts[0].options[0].value, "gemini-5-nova");
        assert_eq!(opts[0].options[0].name, "Gemini 5 Nova");
        // Single-variant fixed model keeps its exact `-medium` ID intact.
        assert_eq!(opts[0].options[1].value, "gpt-oss-120b-medium");
        assert_eq!(
            parse_transcript_model_against("gemini-5-nova-tiered-high", &opts),
            (Some("gemini-5-nova".into()), Some("high"))
        );
        assert_eq!(
            parse_transcript_model_against("gpt-oss-120b-medium", &opts),
            (Some("gpt-oss-120b-medium".into()), None)
        );
    }
}
