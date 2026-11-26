use gravity_protocol::DiffStats;
use serde_json::Value;

pub(crate) const MAX_EDIT_SNIPPET_CHARS: usize = 4_000;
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

/// Strips redundant multi-kilobyte file body payloads from `write_file` after `diff_stats`
/// has already been computed, and caps gigantic `edit_file` snippets to keep timeline JSON lean.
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
            for key in ["Target", "Replacement", "TargetContent", "ReplacementContent"] {
                if let Some(v) = map.get_mut(key)
                    && let Some(s) = v.as_str()
                    && s.len() > MAX_EDIT_SNIPPET_CHARS
                {
                    *v = Value::String(clip_chars(s, MAX_EDIT_SNIPPET_CHARS));
                }
            }
        }
        _ => {}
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
}
