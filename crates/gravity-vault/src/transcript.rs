use std::borrow::Cow;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use gravity_protocol::{NoticeLevel, TimelineItem, TimelineItemKind, TokenUsage, ToolCallInfo};
use memchr::memchr_iter;
use serde::Deserialize;
use serde_json::Value;

use crate::db::VaultError;

const MAX_RECORD_BYTES: usize = 4 * 1024 * 1024;
const MAX_TOOL_OUTPUT_CHARS: usize = 8_000;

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

/// Parses an Antigravity `transcript.jsonl` starting at `start_offset` using
/// single-read buffering, SIMD `memchr` newline scanning, and borrowed zero-copy JSON slices.
/// Only complete newline-terminated lines are consumed when tailing (`start_offset > 0`).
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

    // Estimate item capacity up front to minimize Vec reallocations on large files.
    let mut items = Vec::with_capacity((data.len() / 2048).max(16));

    let mut pos = 0usize;
    for nl in memchr_iter(b'\n', &data) {
        let line_slice = &data[pos..nl];
        let consumed = (nl + 1 - pos) as u64;
        pos = nl + 1;
        process_line_slice(line_slice, consumed, &mut stats, &mut items);
    }

    // Handle final line without trailing newline only during full cold reads (offset == 0).
    if pos < data.len() && effective_offset == 0 {
        let line_slice = &data[pos..];
        let consumed = line_slice.len() as u64;
        process_line_slice(line_slice, consumed, &mut stats, &mut items);
    }

    Ok(TranscriptChunk { items, stats })
}

fn process_line_slice(
    raw_line: &[u8],
    consumed: u64,
    stats: &mut TranscriptParseStats,
    items: &mut Vec<TimelineItem>,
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
            convert_record(raw, items);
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

fn convert_record(raw: RawTranscriptLine<'_>, out: &mut Vec<TimelineItem>) {
    let step = raw.step_index;
    let source = raw.source.as_ref();
    let record_type = raw.record_type.as_ref();

    if (source == "USER_EXPLICIT" || source == "USER")
        && (record_type == "USER_INPUT" || record_type == "REQUEST")
    {
        if let Some(text) = raw.content.as_deref().and_then(extract_user_request) {
            out.push(TimelineItem {
                id: format!("step-{step}-user"),
                step_index: step,
                timestamp: raw.created_at.into_owned(),
                payload: TimelineItemKind::UserMessage { text },
            });
        }
        return;
    }

    if source == "MODEL" && record_type == "PLANNER_RESPONSE" {
        let ts = raw.created_at.as_ref();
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
                        input: tc.args,
                        output: None,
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
        let clipped = clip_chars(trimmed, MAX_TOOL_OUTPUT_CHARS);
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
            TimelineItemKind::UserMessage { text } => assert_eq!(text, "next turn"),
            other => panic!("unexpected payload: {other:?}"),
        }
    }
}
