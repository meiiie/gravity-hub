use std::fs::File;
use std::io::{BufRead, BufReader, Seek, SeekFrom};
use std::path::Path;

use gravity_protocol::{NoticeLevel, TimelineItem, TimelineItemKind, TokenUsage, ToolCallInfo};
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

#[derive(Debug, Deserialize)]
struct RawTranscriptLine {
    #[serde(default)]
    step_index: u64,
    #[serde(default)]
    source: String,
    #[serde(default, rename = "type")]
    record_type: String,
    #[serde(default)]
    created_at: String,
    #[serde(default)]
    content: Option<String>,
    #[serde(default)]
    model: Option<String>,
    #[serde(default)]
    thinking: Option<String>,
    #[serde(default)]
    input_tokens: Option<u64>,
    #[serde(default)]
    output_tokens: Option<u64>,
    #[serde(default)]
    cache_read_tokens: Option<u64>,
    #[serde(default)]
    tool_calls: Vec<RawToolCall>,
}

#[derive(Debug, Deserialize)]
struct RawToolCall {
    #[serde(default)]
    id: Option<String>,
    #[serde(default)]
    name: String,
    #[serde(default)]
    args: Option<Value>,
}

/// Parses an Antigravity `transcript.jsonl` starting at `start_offset`.
/// Only complete newline-terminated lines are consumed so a concurrently-written
/// active file never causes truncated JSON errors.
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

    file.seek(SeekFrom::Start(effective_offset))?;
    let mut reader = BufReader::with_capacity(64 * 1024, file);

    let mut items = Vec::new();
    let mut stats = TranscriptParseStats {
        next_offset: effective_offset,
        ..Default::default()
    };

    let mut buf = Vec::with_capacity(4096);
    loop {
        buf.clear();
        let n = reader.read_until(b'\n', &mut buf)?;
        if n == 0 {
            break;
        }
        // Only consume complete lines; wait for trailing newline on active streams.
        if !buf.ends_with(b"\n") && effective_offset > 0 {
            break;
        }
        stats.next_offset += n as u64;
        stats.bytes_read += n as u64;
        stats.lines_total += 1;

        if buf.len() > MAX_RECORD_BYTES {
            stats.parse_errors += 1;
            continue;
        }

        let line = String::from_utf8_lossy(&buf);
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }

        match serde_json::from_str::<RawTranscriptLine>(trimmed) {
            Ok(raw) => {
                stats.lines_parsed += 1;
                if let Some(ref m) = raw.model
                    && !m.trim().is_empty()
                {
                    stats.latest_model = Some(m.clone());
                }
                convert_record(raw, &mut items);
            }
            Err(_) => {
                stats.parse_errors += 1;
            }
        }
    }

    Ok(TranscriptChunk { items, stats })
}

fn convert_record(raw: RawTranscriptLine, out: &mut Vec<TimelineItem>) {
    let ts = raw.created_at;
    let step = raw.step_index;

    if (raw.source == "USER_EXPLICIT" || raw.source == "USER")
        && (raw.record_type == "USER_INPUT" || raw.record_type == "REQUEST")
    {
        if let Some(text) = raw.content.as_deref().and_then(extract_user_request) {
            out.push(TimelineItem {
                id: format!("step-{step}-user"),
                step_index: step,
                timestamp: ts,
                payload: TimelineItemKind::UserMessage { text },
            });
        }
        return;
    }

    if raw.source == "MODEL" && raw.record_type == "PLANNER_RESPONSE" {
        if let Some(thought) = raw.thinking
            && !thought.trim().is_empty()
        {
            out.push(TimelineItem {
                id: format!("step-{step}-think"),
                step_index: step,
                timestamp: ts.clone(),
                payload: TimelineItemKind::Thinking {
                    text: thought.trim().to_string(),
                },
            });
        }

        for (idx, tc) in raw.tool_calls.into_iter().enumerate() {
            if tc.name.is_empty() {
                continue;
            }
            let call_id = tc.id.unwrap_or_else(|| format!("step-{step}-tool-{idx}"));
            out.push(TimelineItem {
                id: format!("step-{step}-tc-{idx}"),
                step_index: step,
                timestamp: ts.clone(),
                payload: TimelineItemKind::ToolCall {
                    tool: ToolCallInfo {
                        id: call_id,
                        name: tc.name,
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
                timestamp: ts,
                payload: TimelineItemKind::AssistantMessage {
                    text: content,
                    model: raw.model,
                    usage,
                },
            });
        }
        return;
    }

    if raw.source == "MODEL"
        && raw.record_type == "GENERIC"
        && let Some(content) = raw.content
    {
        let trimmed = content.trim();
        if trimmed.is_empty() || trimmed == "OK" {
            return;
        }
        if trimmed.starts_with("<SYSTEM_MESSAGE>") {
            return;
        }
        let clipped = clip_chars(trimmed, MAX_TOOL_OUTPUT_CHARS);
        out.push(TimelineItem {
            id: format!("step-{step}-out"),
            step_index: step,
            timestamp: ts,
            payload: TimelineItemKind::ToolOutput {
                tool_call_id: None,
                text: clipped,
                exit_code: None,
            },
        });
        return;
    }

    if raw.record_type.contains("ERROR")
        && let Some(content) = raw.content
        && !content.trim().is_empty()
    {
        out.push(TimelineItem {
            id: format!("step-{step}-err"),
            step_index: step,
            timestamp: ts,
            payload: TimelineItemKind::Notice {
                level: NoticeLevel::Error,
                text: content.trim().to_string(),
            },
        });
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
        assert_eq!(first.items.len(), 4); // user, thinking, tool_call, assistant
        assert_eq!(
            first.stats.latest_model.as_deref(),
            Some("gemini-4-neon-high")
        );

        // Append one more message and tail strictly from previous next_offset.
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
