use std::borrow::Cow;
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use gravity_protocol::{
    DiffStats, NoticeLevel, TimelineItem, TimelineItemKind, TokenUsage, ToolCallInfo,
};
use memchr::memchr_iter;
use serde::Deserialize;
use serde_json::Value;

use crate::db::VaultError;

const MAX_RECORD_BYTES: usize = 4 * 1024 * 1024;
const MAX_TOOL_OUTPUT_CHARS: usize = 2_400;
const MAX_READ_OUTPUT_CHARS: usize = 320;
const MAX_EDIT_SNIPPET_CHARS: usize = 4_000;

#[derive(Debug, Default)]
pub struct TranscriptParseStats {
    pub lines_total: u64,
    pub lines_parsed: u64,
    pub parse_errors: u64,
    pub bytes_read: u64,
    pub next_offset: u64,
    pub latest_model: Option<String>,
}

#[derive(Debug)]
pub struct TranscriptChunk {
    pub items: Vec<TimelineItem>,
    pub stats: TranscriptParseStats,
}

/// Zero-copy borrowed JSONL record view: avoids heap allocation for unescaped
/// `source`, `type`, `created_at`, `model`, `content`, and `thinking` strings.
#[derive(Debug, Deserialize)]
struct RawTranscriptLine<'a> {
    #[serde(default)]
    step_index: u64,
    #[serde(default, borrow)]
    source: Cow<'a, str>,
    #[serde(default, rename = "type", borrow)]
    record_type: Cow<'a, str>,
    #[serde(default, borrow)]
    created_at: Cow<'a, str>,
    #[serde(default, borrow)]
    content: Option<Cow<'a, str>>,
    #[serde(default, borrow)]
    model: Option<Cow<'a, str>>,
    #[serde(default, borrow)]
    thinking: Option<Cow<'a, str>>,
    #[serde(default)]
    input_tokens: Option<u64>,
    #[serde(default)]
    output_tokens: Option<u64>,
    #[serde(default)]
    cache_read_tokens: Option<u64>,
    #[serde(default)]
    tool_calls: Vec<RawToolCall<'a>>,
    #[serde(default)]
    media: Vec<RawMediaItem<'a>>,
    #[serde(default)]
    truncated_fields: Vec<Cow<'a, str>>,
}

#[derive(Debug, Deserialize)]
struct RawMediaItem<'a> {
    #[serde(default, borrow)]
    uri: Option<Cow<'a, str>>,
    #[serde(default, borrow)]
    mime_type: Option<Cow<'a, str>>,
}

#[derive(Debug, Deserialize)]
struct RawToolCall<'a> {
    #[serde(default, borrow)]
    id: Option<Cow<'a, str>>,
    #[serde(default, borrow)]
    name: Cow<'a, str>,
    #[serde(default)]
    args: Option<Value>,
}

#[derive(Debug, Deserialize)]
struct FullStepLine<'a> {
    #[serde(default)]
    step_index: u64,
    #[serde(default, borrow)]
    content: Option<Cow<'a, str>>,
    #[serde(default, borrow)]
    tool_calls: Vec<RawToolCall<'a>>,
}

/// Parses an Antigravity `transcript.jsonl` starting at `start_offset` using
/// single-read buffering, SIMD `memchr` newline scanning, and borrowed zero-copy JSON slices.
/// When compact `transcript.jsonl` truncates large `write_file`/`edit_file` args or long user
/// messages, enriches exact `+N -M` diff stats and full user text from sibling `transcript_full.jsonl`.
pub fn parse_transcript_from_offset(
    path: &Path,
    start_offset: u64,
) -> Result<TranscriptChunk, VaultError> {
    let mut file = File::open(path)?;
    let file_len = file.metadata()?.len();
    let effective_offset = if start_offset > file_len {
        0
    } else {
        start_offset
    };

    let remaining = usize::try_from(file_len.saturating_sub(effective_offset)).unwrap_or(0);
    let mut stats = TranscriptParseStats {
        next_offset: effective_offset,
        ..Default::default()
    };

    if remaining == 0 {
        return Ok(TranscriptChunk {
            items: Vec::new(),
            stats,
        });
    }

    file.seek(SeekFrom::Start(effective_offset))?;
    let mut data = Vec::with_capacity(remaining);
    file.read_to_end(&mut data)?;

    let mut items = Vec::with_capacity((data.len() / 2048).max(16));
    let mut truncated_diff_steps = HashSet::new();
    let mut truncated_user_steps = HashSet::new();
    let session_id = extract_session_id_from_path(path);

    let mut pos = 0usize;
    for nl in memchr_iter(b'\n', &data) {
        let line_slice = &data[pos..nl];
        let consumed = (nl + 1 - pos) as u64;
        pos = nl + 1;
        process_line_slice(
            line_slice,
            consumed,
            session_id.as_deref(),
            &mut stats,
            &mut items,
            &mut truncated_diff_steps,
            &mut truncated_user_steps,
        );
    }

    // Handle final line without trailing newline only during full cold reads (offset == 0).
    if pos < data.len() && effective_offset == 0 {
        let line_slice = &data[pos..];
        let consumed = line_slice.len() as u64;
        process_line_slice(
            line_slice,
            consumed,
            session_id.as_deref(),
            &mut stats,
            &mut items,
            &mut truncated_diff_steps,
            &mut truncated_user_steps,
        );
    }

    if (!truncated_diff_steps.is_empty() || !truncated_user_steps.is_empty())
        && let Some(parent) = path.parent()
    {
        let full_path = parent.join("transcript_full.jsonl");
        if full_path.is_file() {
            enrich_truncated_from_full(
                &full_path,
                &truncated_diff_steps,
                &truncated_user_steps,
                &mut items,
            );
        }
    }

    Ok(TranscriptChunk { items, stats })
}

fn extract_session_id_from_path(path: &Path) -> Option<String> {
    let logs = path.parent()?;
    if logs.file_name()?.to_string_lossy() != "logs" {
        return None;
    }
    let sys = logs.parent()?;
    if sys.file_name()?.to_string_lossy() != ".system_generated" {
        return None;
    }
    let session_dir = sys.parent()?;
    let id = session_dir.file_name()?.to_string_lossy().to_string();
    if id.is_empty() || id.contains(['/', '\\']) || id.contains("..") {
        None
    } else {
        Some(id)
    }
}

fn extract_media_urls(session_id: Option<&str>, media: &[RawMediaItem<'_>]) -> Vec<String> {
    let Some(sid) = session_id else {
        return Vec::new();
    };
    let mut urls = Vec::new();
    for item in media {
        let Some(uri) = item.uri.as_deref() else {
            continue;
        };
        if let Some(mime) = item.mime_type.as_deref()
            && !mime.is_empty()
            && !mime.starts_with("image/")
        {
            continue;
        }
        let normalized = uri.replace('\\', "/");
        if let Some((_, file)) = normalized.rsplit_once("/.user_uploaded/") {
            let fname = file.trim();
            if !fname.is_empty() && !fname.contains(['/', '\\', '\0']) && !fname.contains("..") {
                urls.push(format!("/api/sessions/{sid}/media/{fname}"));
            }
        }
    }
    urls
}

fn process_line_slice(
    raw_line: &[u8],
    consumed: u64,
    session_id: Option<&str>,
    stats: &mut TranscriptParseStats,
    items: &mut Vec<TimelineItem>,
    truncated_diff_steps: &mut HashSet<u64>,
    truncated_user_steps: &mut HashSet<u64>,
) {
    stats.next_offset += consumed;
    stats.bytes_read += consumed;
    stats.lines_total += 1;

    if raw_line.len() > MAX_RECORD_BYTES {
        stats.parse_errors += 1;
        return;
    }

    let trimmed = trim_ascii_whitespace(raw_line);
    if trimmed.is_empty() {
        return;
    }

    match serde_json::from_slice::<RawTranscriptLine<'_>>(trimmed) {
        Ok(raw) => {
            stats.lines_parsed += 1;
            if let Some(ref m) = raw.model {
                let mt = m.trim();
                if !mt.is_empty() {
                    stats.latest_model = Some(mt.to_string());
                }
            }
            convert_record(
                raw,
                session_id,
                items,
                truncated_diff_steps,
                truncated_user_steps,
            );
        }
        Err(_) => {
            stats.parse_errors += 1;
        }
    }
}

fn trim_ascii_whitespace(mut bytes: &[u8]) -> &[u8] {
    while let Some((first, rest)) = bytes.split_first() {
        if first.is_ascii_whitespace() {
            bytes = rest;
        } else {
            break;
        }
    }
    while let Some((last, rest)) = bytes.split_last() {
        if last.is_ascii_whitespace() {
            bytes = rest;
        } else {
            break;
        }
    }
    bytes
}

/// Strips redundant multi-kilobyte file body payloads from `write_file` after `diff_stats`
/// has already been computed, and caps gigantic `edit_file` snippets to keep timeline JSON lean.
fn compact_tool_args(name: &str, args: Option<Value>) -> Option<Value> {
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

fn is_file_mutation_tool(name: &str) -> bool {
    matches!(
        name,
        "write_file"
            | "write_to_file"
            | "edit_file"
            | "replace_file_content"
            | "multi_replace_file_content"
    )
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

fn compute_diff_stats(name: &str, args: Option<&Value>) -> Option<DiffStats> {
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

/// Fast zero-deserialization extractor for `"step_index":<u64>` near the start of a JSONL line.
fn extract_step_index_fast(line: &[u8]) -> Option<u64> {
    const NEEDLE: &[u8] = b"\"step_index\":";
    let search_window = &line[..line.len().min(128)];
    let idx = search_window
        .windows(NEEDLE.len())
        .position(|w| w == NEEDLE)?;
    let mut rest = &search_window[idx + NEEDLE.len()..];
    while let Some((b, tail)) = rest.split_first() {
        if b.is_ascii_whitespace() {
            rest = tail;
        } else {
            break;
        }
    }
    let mut num = 0u64;
    let mut digits = 0usize;
    for &b in rest {
        if b.is_ascii_digit() {
            num = num.checked_mul(10)?.checked_add(u64::from(b - b'0'))?;
            digits += 1;
        } else {
            break;
        }
    }
    (digits > 0).then_some(num)
}

fn enrich_truncated_from_full(
    full_path: &Path,
    wanted_diff_steps: &HashSet<u64>,
    wanted_user_steps: &HashSet<u64>,
    items: &mut [TimelineItem],
) {
    let Ok(mut file) = File::open(full_path) else {
        return;
    };
    let Ok(meta) = file.metadata() else {
        return;
    };
    // Guard against multi-hundred-MB pathological full logs on constrained machines.
    if meta.len() > 64 * 1024 * 1024 {
        return;
    }
    let mut data = Vec::with_capacity(usize::try_from(meta.len()).unwrap_or(0));
    if file.read_to_end(&mut data).is_err() {
        return;
    }

    // Map (step_index, tool_idx) -> exact DiffStats and step_index -> full user text
    let mut exact_stats: HashMap<(u64, usize), DiffStats> = HashMap::new();
    let mut exact_user_text: HashMap<u64, String> = HashMap::new();
    let mut pos = 0usize;
    for nl in memchr_iter(b'\n', &data) {
        let line = &data[pos..nl];
        pos = nl + 1;
        let Some(step) = extract_step_index_fast(line) else {
            continue;
        };
        let need_diff = wanted_diff_steps.contains(&step);
        let need_user = wanted_user_steps.contains(&step);
        if !need_diff && !need_user {
            continue;
        }
        if let Ok(parsed) =
            serde_json::from_slice::<FullStepLine<'_>>(trim_ascii_whitespace(line))
        {
            if need_diff {
                for (idx, tc) in parsed.tool_calls.iter().enumerate() {
                    if let Some(ds) = compute_diff_stats(tc.name.as_ref(), tc.args.as_ref()) {
                        exact_stats.insert((parsed.step_index, idx), ds);
                    }
                }
            }
            if need_user
                && let Some(full_text) = parsed.content.as_deref().and_then(extract_user_request)
            {
                exact_user_text.insert(parsed.step_index, full_text);
            }
        }
    }

    if exact_stats.is_empty() && exact_user_text.is_empty() {
        return;
    }

    let mut per_step_counter: HashMap<u64, usize> = HashMap::new();
    for item in items.iter_mut() {
        match &mut item.payload {
            TimelineItemKind::ToolCall { tool } => {
                let entry = per_step_counter.entry(item.step_index).or_insert(0);
                let idx = *entry;
                *entry += 1;
                if let Some(ds) = exact_stats.get(&(item.step_index, idx)) {
                    tool.diff_stats = Some(*ds);
                }
            }
            TimelineItemKind::UserMessage { text, .. } => {
                if let Some(full) = exact_user_text.get(&item.step_index) {
                    text.clone_from(full);
                }
            }
            _ => {}
        }
    }
}

fn convert_record(
    raw: RawTranscriptLine<'_>,
    session_id: Option<&str>,
    out: &mut Vec<TimelineItem>,
    truncated_diff_steps: &mut HashSet<u64>,
    truncated_user_steps: &mut HashSet<u64>,
) {
    let step = raw.step_index;
    let source = raw.source.as_ref();
    let record_type = raw.record_type.as_ref();

    if (source == "USER_EXPLICIT" || source == "USER")
        && (record_type == "USER_INPUT" || record_type == "REQUEST")
    {
        let images = extract_media_urls(session_id, &raw.media);
        let text_opt = raw.content.as_deref().and_then(extract_user_request);
        if text_opt.is_some() || !images.is_empty() {
            let text = text_opt.unwrap_or_default();
            if raw.truncated_fields.iter().any(|f| f.as_ref() == "content")
                || text.contains("<truncated ")
            {
                truncated_user_steps.insert(step);
            }
            out.push(TimelineItem {
                id: format!("step-{step}-user"),
                step_index: step,
                timestamp: raw.created_at.into_owned(),
                payload: TimelineItemKind::UserMessage { text, images },
            });
        }
        return;
    }

    if source == "MODEL" && record_type == "PLANNER_RESPONSE" {
        let ts = raw.created_at.as_ref();
        let has_truncated_tools = raw
            .truncated_fields
            .iter()
            .any(|f| f.as_ref() == "tool_calls");

        if let Some(thought) = raw.thinking.as_deref() {
            let trimmed = thought.trim();
            if !trimmed.is_empty() {
                out.push(TimelineItem {
                    id: format!("step-{step}-think"),
                    step_index: step,
                    timestamp: ts.to_string(),
                    payload: TimelineItemKind::Thinking {
                        text: trimmed.to_string(),
                    },
                });
            }
        }

        for (idx, tc) in raw.tool_calls.into_iter().enumerate() {
            if tc.name.is_empty() {
                continue;
            }
            if has_truncated_tools && is_file_mutation_tool(tc.name.as_ref()) {
                truncated_diff_steps.insert(step);
            }
            let diff_stats = compute_diff_stats(tc.name.as_ref(), tc.args.as_ref());
            let compact_input = compact_tool_args(tc.name.as_ref(), tc.args);
            let call_id = tc
                .id
                .map_or_else(|| format!("step-{step}-tool-{idx}"), Cow::into_owned);
            out.push(TimelineItem {
                id: format!("step-{step}-tc-{idx}"),
                step_index: step,
                timestamp: ts.to_string(),
                payload: TimelineItemKind::ToolCall {
                    tool: ToolCallInfo {
                        id: call_id,
                        name: tc.name.into_owned(),
                        title: None,
                        kind: None,
                        status: Some("completed".to_string()),
                        input: compact_input,
                        output: None,
                        diff_stats,
                    },
                },
            });
        }

        if let Some(content) = raw.content
            && !content.trim().is_empty()
        {
            let usage = match (raw.input_tokens, raw.output_tokens) {
                (Some(inp), Some(out_tok)) => Some(TokenUsage {
                    input_tokens: inp,
                    output_tokens: out_tok,
                    cached_read_tokens: raw.cache_read_tokens.unwrap_or(0),
                    thought_tokens: 0,
                }),
                _ => None,
            };
            out.push(TimelineItem {
                id: format!("step-{step}-asst"),
                step_index: step,
                timestamp: raw.created_at.into_owned(),
                payload: TimelineItemKind::AssistantMessage {
                    text: content.into_owned(),
                    model: raw.model.map(Cow::into_owned),
                    usage,
                },
            });
        }
        return;
    }

    if source == "MODEL"
        && record_type == "GENERIC"
        && let Some(content) = raw.content.as_deref()
    {
        let trimmed = content.trim();
        if trimmed.is_empty() || trimmed == "OK" || trimmed.starts_with("<SYSTEM_MESSAGE>") {
            return;
        }
        // Raw `read_file` dumps account for >60% of heavy transcript bytes and are never
        // displayed inline; keep a compact header preview while preserving full command logs.
        let limit = if trimmed.contains("Showing lines ") || trimmed.contains("Showing binary file")
        {
            MAX_READ_OUTPUT_CHARS
        } else {
            MAX_TOOL_OUTPUT_CHARS
        };
        let clipped = clip_chars(trimmed, limit);
        out.push(TimelineItem {
            id: format!("step-{step}-out"),
            step_index: step,
            timestamp: raw.created_at.into_owned(),
            payload: TimelineItemKind::ToolOutput {
                tool_call_id: None,
                text: clipped,
                exit_code: None,
            },
        });
        return;
    }

    if record_type.contains("ERROR")
        && let Some(content) = raw.content.as_deref()
    {
        let trimmed = content.trim();
        if !trimmed.is_empty() {
            out.push(TimelineItem {
                id: format!("step-{step}-err"),
                step_index: step,
                timestamp: raw.created_at.into_owned(),
                payload: TimelineItemKind::Notice {
                    level: NoticeLevel::Error,
                    text: trimmed.to_string(),
                },
            });
        }
    }
}

pub fn extract_user_request(content: &str) -> Option<String> {
    const OPENER: &str = "<USER_REQUEST>";
    const CLOSER: &str = "</USER_REQUEST>";
    let body = if let Some(start) = content.find(OPENER) {
        let after = &content[start + OPENER.len()..];
        if let Some(end) = after.find(CLOSER) {
            &after[..end]
        } else {
            after
        }
    } else {
        content
    };
    let trimmed = body.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn clip_chars(s: &str, max_chars: usize) -> String {
    if s.len() <= max_chars {
        return s.to_string();
    }
    if s.chars().count() <= max_chars {
        return s.to_string();
    }
    let mut out: String = s.chars().take(max_chars).collect();
    out.push_str("\n… [truncated]");
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn parses_full_transcript_and_supports_incremental_tail() {
        let mut tmp = tempfile::NamedTempFile::new().unwrap();
        writeln!(
            tmp,
            r#"{{"step_index":0,"source":"USER_EXPLICIT","type":"USER_INPUT","created_at":"2026-11-25T13:00:00Z","content":"<USER_REQUEST>\nhello world\n</USER_REQUEST>"}}"#
        )
        .unwrap();
        writeln!(
            tmp,
            r#"{{"step_index":1,"source":"MODEL","type":"PLANNER_RESPONSE","created_at":"2026-11-25T13:00:02Z","model":"gemini-4-neon-high","thinking":"pondering","input_tokens":100,"output_tokens":20,"tool_calls":[{{"name":"read_file","args":{{"Path":"a.rs"}}}}],"content":"done!"}}"#
        )
        .unwrap();
        tmp.flush().unwrap();

        let first = parse_transcript_from_offset(tmp.path(), 0).unwrap();
        assert_eq!(first.stats.lines_parsed, 2);
        assert_eq!(first.stats.parse_errors, 0);
        assert_eq!(first.items.len(), 4);
        assert_eq!(
            first.stats.latest_model.as_deref(),
            Some("gemini-4-neon-high")
        );

        writeln!(
            tmp,
            r#"{{"step_index":2,"source":"USER_EXPLICIT","type":"USER_INPUT","created_at":"2026-11-25T13:01:00Z","content":"<USER_REQUEST>\nnext turn\n</USER_REQUEST>"}}"#
        )
        .unwrap();
        tmp.flush().unwrap();

        let delta = parse_transcript_from_offset(tmp.path(), first.stats.next_offset).unwrap();
        assert_eq!(delta.stats.lines_parsed, 1);
        assert_eq!(delta.items.len(), 1);
        match &delta.items[0].payload {
            TimelineItemKind::UserMessage { text, images } => {
                assert_eq!(text, "next turn");
                assert!(images.is_empty());
            }
            other => panic!("unexpected payload: {other:?}"),
        }
    }

    #[test]
    fn enriches_truncated_write_file_diff_stats_from_sibling_full_log() {
        let dir = tempfile::tempdir().unwrap();
        let compact = dir.path().join("transcript.jsonl");
        let full = dir.path().join("transcript_full.jsonl");

        std::fs::write(
            &compact,
            "{\"step_index\":7,\"source\":\"MODEL\",\"type\":\"PLANNER_RESPONSE\",\"created_at\":\"2026-11-25T13:00:00Z\",\"truncated_fields\":[\"tool_calls\"],\"tool_calls\":[{\"name\":\"write_file\",\"args\":{\"Path\":\"a.ts\",\"Content\":\"line1\\nline2\"}}]}\n",
        )
        .unwrap();
        std::fs::write(
            &full,
            "{\"step_index\":7,\"source\":\"MODEL\",\"type\":\"PLANNER_RESPONSE\",\"created_at\":\"2026-11-25T13:00:00Z\",\"tool_calls\":[{\"name\":\"write_file\",\"args\":{\"Path\":\"a.ts\",\"Content\":\"l1\\nl2\\nl3\\nl4\\nl5\"}}]}\n",
        )
        .unwrap();

        let chunk = parse_transcript_from_offset(&compact, 0).unwrap();
        assert_eq!(chunk.items.len(), 1);
        match &chunk.items[0].payload {
            TimelineItemKind::ToolCall { tool } => {
                let ds = tool.diff_stats.expect("expected exact diff_stats");
                assert_eq!(ds.added, 5);
                assert_eq!(ds.removed, 0);
                assert!(ds.is_new_file);
            }
            other => panic!("unexpected payload: {other:?}"),
        }
    }
}
