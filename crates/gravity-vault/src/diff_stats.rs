use gravity_protocol::DiffStats;
use serde_json::Value;

pub(crate) const MAX_EDIT_SNIPPET_CHARS: usize = 2_000;
const MAX_GENERIC_ARG_CHARS: usize = 1_400;
const DIFF_CONTEXT_LINES: usize = 3;
const TRUNCATED_SUFFIX: &str = "\n… [truncated]";

/// Single-pass UTF-8 safe truncation using `char_indices().nth()` + contiguous byte-slice memcpy.
pub(crate) fn clip_chars(s: &str, max_chars: usize) -> String {
    if s.len() <= max_chars {
        return s.to_string();
    }
    let Some((byte_idx, _)) = s.char_indices().nth(max_chars) else {
        return s.to_string();
    };
    let mut out = String::with_capacity(byte_idx + TRUNCATED_SUFFIX.len());
    out.push_str(&s[..byte_idx]);
    out.push_str(TRUNCATED_SUFFIX);
    out
}

/// Trims identical leading/trailing lines between `old_str` and `new_str`, keeping up to
/// `DIFF_CONTEXT_LINES` of surrounding context on each side so the UI renders identical
/// contextual diffs while cutting redundant JSON bytes by 50–70% on large sessions.
fn trim_edit_pair_context(old_str: &str, new_str: &str) -> (String, String) {
    let old_lines: Vec<&str> = old_str.split('\n').collect();
    let new_lines: Vec<&str> = new_str.split('\n').collect();

    let mut prefix = 0usize;
    while prefix < old_lines.len()
        && prefix < new_lines.len()
        && old_lines[prefix] == new_lines[prefix]
    {
        prefix += 1;
    }

    let mut old_end = old_lines.len();
    let mut new_end = new_lines.len();
    while old_end > prefix && new_end > prefix && old_lines[old_end - 1] == new_lines[new_end - 1] {
        old_end -= 1;
        new_end -= 1;
    }

    let keep_start = prefix.saturating_sub(DIFF_CONTEXT_LINES);
    let keep_old_end = (old_end + DIFF_CONTEXT_LINES).min(old_lines.len());
    let keep_new_end = (new_end + DIFF_CONTEXT_LINES).min(new_lines.len());

    let trimmed_old = old_lines[keep_start..keep_old_end].join("\n");
    let trimmed_new = new_lines[keep_start..keep_new_end].join("\n");
    (
        clip_chars(&trimmed_old, MAX_EDIT_SNIPPET_CHARS),
        clip_chars(&trimmed_new, MAX_EDIT_SNIPPET_CHARS),
    )
}

/// Strips redundant multi-kilobyte file body payloads from `write_file` after `diff_stats`
/// has already been computed, trims unchanged outer context from `edit_file`, and caps
/// oversized generic string arguments to keep huge session JSON lean over mobile networks.
pub(crate) fn compact_tool_args(name: &str, args: Option<Value>) -> Option<Value> {
    let mut val = args?;
    let Some(map) = val.as_object_mut() else {
        return Some(val);
    };
    match name {
        "write_file" | "write_to_file" => {
            map.remove("Content");
            map.remove("CodeContent");
        }
        "edit_file" | "replace_file_content" => {
            let pair_keys = if map.contains_key("Target") || map.contains_key("Replacement") {
                Some(("Target", "Replacement"))
            } else if map.contains_key("TargetContent") || map.contains_key("ReplacementContent") {
                Some(("TargetContent", "ReplacementContent"))
            } else {
                None
            };
            if let Some((old_key, new_key)) = pair_keys {
                let old_str = map.get(old_key).and_then(unwrap_json_string);
                let new_str = map.get(new_key).and_then(unwrap_json_string);
                if let (Some(o), Some(n)) = (old_str, new_str) {
                    let (co, cn) = trim_edit_pair_context(&o, &n);
                    map.insert(old_key.to_string(), Value::String(co));
                    map.insert(new_key.to_string(), Value::String(cn));
                } else {
                    for key in [old_key, new_key] {
                        if let Some(v) = map.get_mut(key)
                            && let Some(s) = v.as_str()
                            && s.len() > MAX_EDIT_SNIPPET_CHARS
                        {
                            *v = Value::String(clip_chars(s, MAX_EDIT_SNIPPET_CHARS));
                        }
                    }
                }
            }
        }
        _ => {
            for (k, v) in map.iter_mut() {
                if k == "Path" || k == "TargetFile" || k == "AbsolutePath" || k == "DirectoryPath" {
                    continue;
                }
                if let Some(s) = v.as_str()
                    && s.len() > MAX_GENERIC_ARG_CHARS
                {
                    *v = Value::String(clip_chars(s, MAX_GENERIC_ARG_CHARS));
                }
            }
        }
    }
    Some(val)
}

pub(crate) fn is_file_mutation_tool(name: &str) -> bool {
    matches!(
        name,
        "write_file"
            | "write_to_file"
            | "edit_file"
            | "replace_file_content"
            | "multi_replace_file_content"
    )
}

pub(crate) fn compute_diff_stats(name: &str, args: Option<&Value>) -> Option<DiffStats> {
    let map = args?.as_object()?;
    match name {
        "edit_file" | "replace_file_content" => {
            let target = map
                .get("Target")
                .or_else(|| map.get("TargetContent"))
                .and_then(unwrap_json_string)
                .unwrap_or_default();
            let replacement = map
                .get("Replacement")
                .or_else(|| map.get("ReplacementContent"))
                .and_then(unwrap_json_string)
                .unwrap_or_default();
            let (added, removed) = count_changed_lines(&target, &replacement);
            Some(DiffStats {
                added,
                removed,
                is_new_file: false,
            })
        }
        "write_file" | "write_to_file" => {
            let content = map
                .get("Content")
                .or_else(|| map.get("CodeContent"))
                .and_then(unwrap_json_string)
                .unwrap_or_default();
            let overwrite = map.get("Overwrite").is_some_and(unwrap_json_bool);
            let lines = if content.is_empty() {
                0
            } else {
                u32::try_from(content.split('\n').count()).unwrap_or(u32::MAX)
            };
            Some(DiffStats {
                added: lines,
                removed: 0,
                is_new_file: !overwrite,
            })
        }
        _ => None,
    }
}

fn unwrap_json_string(val: &Value) -> Option<String> {
    let s = val.as_str()?;
    let trimmed = s.trim();
    if trimmed.starts_with('"')
        && trimmed.ends_with('"')
        && let Ok(decoded) = serde_json::from_str::<String>(trimmed)
    {
        return Some(decoded);
    }
    Some(s.to_string())
}

fn unwrap_json_bool(val: &Value) -> bool {
    if let Some(b) = val.as_bool() {
        return b;
    }
    val.as_str().is_some_and(|s| s.trim() == "true")
}

fn count_changed_lines(old_str: &str, new_str: &str) -> (u32, u32) {
    let old_lines: Vec<&str> = if old_str.is_empty() {
        Vec::new()
    } else {
        old_str.split('\n').collect()
    };
    let new_lines: Vec<&str> = if new_str.is_empty() {
        Vec::new()
    } else {
        new_str.split('\n').collect()
    };

    let mut prefix = 0usize;
    while prefix < old_lines.len()
        && prefix < new_lines.len()
        && old_lines[prefix] == new_lines[prefix]
    {
        prefix += 1;
    }

    let mut old_end = old_lines.len();
    let mut new_end = new_lines.len();
    while old_end > prefix && new_end > prefix && old_lines[old_end - 1] == new_lines[new_end - 1] {
        old_end -= 1;
        new_end -= 1;
    }

    let removed = u32::try_from(old_end.saturating_sub(prefix)).unwrap_or(u32::MAX);
    let added = u32::try_from(new_end.saturating_sub(prefix)).unwrap_or(u32::MAX);
    (added, removed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clips_multibyte_vietnamese_utf8_safely_in_single_pass() {
        let text = "Tiếng Việt có dấu rất dài";
        let clipped = clip_chars(text, 10);
        assert!(clipped.starts_with("Tiếng Việt"));
        assert!(clipped.ends_with("\n… [truncated]"));
        assert_eq!(clip_chars("ngắn", 10), "ngắn");
    }

    #[test]
    fn counts_changed_lines_trimming_unchanged_outer_context() {
        let (added, removed) = count_changed_lines("a\nb\nc\nd", "a\nx\ny\nd");
        assert_eq!((added, removed), (2, 2));
    }

    #[test]
    fn trims_unchanged_outer_lines_while_preserving_context_and_hunk() {
        let old = "l1\nl2\nl3\nl4\nl5\nOLD\nl6\nl7\nl8\nl9\nl10";
        let new = "l1\nl2\nl3\nl4\nl5\nNEW\nl6\nl7\nl8\nl9\nl10";
        let (co, cn) = trim_edit_pair_context(old, new);
        assert!(!co.contains("l1\n"));
        assert!(co.contains("l3\nl4\nl5\nOLD\nl6\nl7\nl8"));
        assert!(cn.contains("l3\nl4\nl5\nNEW\nl6\nl7\nl8"));
        assert!(!cn.contains("l10"));
    }
}
