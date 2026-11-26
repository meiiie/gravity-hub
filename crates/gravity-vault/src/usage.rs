use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{BufRead, BufReader};
use std::path::Path;
use std::time::{Duration, SystemTime};

use chrono::{DateTime, Utc};
use gravity_protocol::{ModelUsageBucket, UsageSummaryResponse};
use memchr::memmem;
use rusqlite::{Connection, OpenFlags};
use serde_json::Value;

use crate::db::VaultRoots;

const WINDOW_5H_SECS: i64 = 5 * 3600;
const WINDOW_24H_SECS: i64 = 24 * 3600;

/// Computes real local Antigravity usage telemetry across the 5-hour rolling quota window
/// and 24-hour window from local transcripts, combined with read-only plan tier and AI credits
/// from Antigravity's local `state.vscdb` (never reading any credential or token fields).
pub fn collect_usage_summary(roots: Option<&VaultRoots>) -> UsageSummaryResponse {
    let now = Utc::now();
    let cutoff_5h = now.timestamp() - WINDOW_5H_SECS;
    let cutoff_24h = now.timestamp() - WINDOW_24H_SECS;

    let mut resp = UsageSummaryResponse {
        computed_at: now.to_rfc3339(),
        ..UsageSummaryResponse::default()
    };

    let mut buckets: BTreeMap<String, ModelUsageBucket> = BTreeMap::new();

    if let Some(plan) = read_antigravity_plan_and_credits(now.timestamp()) {
        resp.plan_name = plan.plan_name;
        resp.plan_tier = plan.plan_tier;
        resp.available_credits = plan.available_credits;
        for q in plan.fresh_quotas {
            let (key, display) = canonical_model_family(&q.label);
            let entry = buckets
                .entry(key.to_string())
                .or_insert_with(|| ModelUsageBucket {
                    model_key: key.to_string(),
                    display_name: display.to_string(),
                    ..ModelUsageBucket::default()
                });
            entry.cached_quota_pct = Some(q.pct);
            entry.quota_reset_at = q.reset_at;
        }
    }

    if let Some(r) = roots {
        for root in [&r.app_root, &r.cli_root] {
            scan_brain_transcripts(root, cutoff_5h, cutoff_24h, &mut buckets);
        }
    }

    let mut models: Vec<ModelUsageBucket> = buckets.into_values().collect();
    models.sort_by(|a, b| {
        b.calls_5h
            .cmp(&a.calls_5h)
            .then_with(|| b.output_tokens_5h.cmp(&a.output_tokens_5h))
            .then_with(|| b.calls_24h.cmp(&a.calls_24h))
            .then_with(|| a.display_name.cmp(&b.display_name))
    });

    for m in &models {
        resp.total_calls_5h += m.calls_5h;
        resp.total_input_5h += m.input_tokens_5h;
        resp.total_cached_5h += m.cached_tokens_5h;
        resp.total_output_5h += m.output_tokens_5h;
        resp.total_calls_24h += m.calls_24h;
        resp.total_input_24h += m.input_tokens_24h;
        resp.total_cached_24h += m.cached_tokens_24h;
        resp.total_output_24h += m.output_tokens_24h;
    }
    resp.models = models;
    resp
}

fn scan_brain_transcripts(
    root: &Path,
    cutoff_5h: i64,
    cutoff_24h: i64,
    buckets: &mut BTreeMap<String, ModelUsageBucket>,
) {
    let brain_dir = root.join("brain");
    let Ok(entries) = fs::read_dir(&brain_dir) else {
        return;
    };
    let mtime_cutoff = SystemTime::now()
        .checked_sub(Duration::from_hours(25))
        .unwrap_or(SystemTime::UNIX_EPOCH);
    let model_finder = memmem::Finder::new(b"\"model\"");
    let mut line_buf = Vec::with_capacity(8 * 1024);

    for entry in entries.flatten() {
        let path = entry
            .path()
            .join(".system_generated")
            .join("logs")
            .join("transcript.jsonl");
        let Ok(meta) = fs::metadata(&path) else {
            continue;
        };
        if meta.modified().is_ok_and(|m| m < mtime_cutoff) {
            continue;
        }
        let Ok(file) = File::open(&path) else {
            continue;
        };
        let mut reader = BufReader::with_capacity(64 * 1024, file);
        loop {
            line_buf.clear();
            let Ok(n) = reader.read_until(b'\n', &mut line_buf) else {
                break;
            };
            if n == 0 {
                break;
            }
            if model_finder.find(&line_buf).is_none() {
                continue;
            }
            let Ok(val) = serde_json::from_slice::<Value>(&line_buf) else {
                continue;
            };
            let Some(model_raw) = val.get("model").and_then(Value::as_str) else {
                continue;
            };
            let ts = val
                .get("created_at")
                .and_then(Value::as_str)
                .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
                .map(|dt| dt.timestamp());
            let Some(ts_sec) = ts else {
                continue;
            };
            if ts_sec < cutoff_24h {
                continue;
            }

            let in_tok = val.get("input_tokens").and_then(Value::as_u64).unwrap_or(0);
            let cache_tok = val
                .get("cache_read_tokens")
                .and_then(Value::as_u64)
                .unwrap_or(0);
            let out_tok = val.get("output_tokens").and_then(Value::as_u64).unwrap_or(0);

            let (key, display) = canonical_model_family(model_raw);
            let bucket = buckets
                .entry(key.to_string())
                .or_insert_with(|| ModelUsageBucket {
                    model_key: key.to_string(),
                    display_name: display.to_string(),
                    ..ModelUsageBucket::default()
                });
            bucket.calls_24h += 1;
            bucket.input_tokens_24h += in_tok;
            bucket.cached_tokens_24h += cache_tok;
            bucket.output_tokens_24h += out_tok;

            if ts_sec >= cutoff_5h {
                bucket.calls_5h += 1;
                bucket.input_tokens_5h += in_tok;
                bucket.cached_tokens_5h += cache_tok;
                bucket.output_tokens_5h += out_tok;
            }
        }
    }
}

pub(crate) fn canonical_model_family(raw: &str) -> (&'static str, &'static str) {
    let lower = raw.trim().to_ascii_lowercase();
    if lower.starts_with("gemini-pro-orchestrator-neon") {
        ("gemini-pro-orchestrator-neon", "Orchestrator (Neon)")
    } else if lower.starts_with("gemini-pro-orchestrator-argon") {
        ("gemini-pro-orchestrator-argon", "Orchestrator (Argon)")
    } else if lower.starts_with("gemini-pro-orchestrator") {
        ("gemini-pro-orchestrator", "Orchestrator (Carbon)")
    } else if lower.starts_with("gemini-4-neon") || lower.contains("gemini 4 neon") {
        ("gemini-4-neon", "Gemini 4 Neon")
    } else if lower.starts_with("gemini-4-carbon") || lower.contains("gemini 4 carbon") {
        ("gemini-4-carbon", "Gemini 4 Carbon")
    } else if lower.starts_with("gemini-4-argon") || lower.contains("gemini 4 argon") {
        ("gemini-4-argon", "Gemini 4 Argon")
    } else if lower.starts_with("gemini-4-hydrogen") || lower.contains("gemini 4 hydrogen") {
        ("gemini-4-hydrogen", "Gemini 4 Hydrogen")
    } else if lower.starts_with("gemini-3.8-flash")
        || lower.starts_with("gemini-3-8-flash")
        || lower.contains("gemini 3.8 flash")
    {
        ("gemini-3.8-flash", "Gemini 3.8 Flash")
    } else if lower.contains("claude") && lower.contains("opus") {
        ("claude-opus-4-6-thinking", "Claude Opus 4.6 (Thinking)")
    } else if lower.contains("claude") && lower.contains("sonnet") {
        ("claude-sonnet-4-6", "Claude Sonnet 4.6 (Thinking)")
    } else if lower.contains("gpt-oss") {
        ("gpt-oss-120b-medium", "GPT-OSS 120B (Medium)")
    } else {
        ("other", "Other Models")
    }
}

struct CachedQuotaRow {
    label: String,
    pct: u8,
    reset_at: Option<String>,
}

struct LocalPlanSnapshot {
    plan_name: Option<String>,
    plan_tier: Option<String>,
    available_credits: Option<u64>,
    fresh_quotas: Vec<CachedQuotaRow>,
}

fn read_antigravity_plan_and_credits(now_sec: i64) -> Option<LocalPlanSnapshot> {
    let config_dir = dirs::config_dir()?;
    let vscdb = config_dir
        .join("Antigravity")
        .join("User")
        .join("globalStorage")
        .join("state.vscdb");
    if !vscdb.is_file() {
        return None;
    }

    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let conn = Connection::open_with_flags(&vscdb, flags).ok()?;
    let _ = conn.busy_timeout(Duration::from_millis(120));

    let mut snap = LocalPlanSnapshot {
        plan_name: None,
        plan_tier: None,
        available_credits: None,
        fresh_quotas: Vec::new(),
    };

    if let Ok(raw_credits) = conn.query_row::<String, _, _>(
        "SELECT value FROM ItemTable WHERE key = 'antigravityUnifiedStateSync.modelCredits'",
        [],
        |r| r.get(0),
    ) && let Some(bytes) = b64_decode(&raw_credits)
    {
        for (k, inner_bytes) in extract_sentinel_entries(&bytes) {
            if k == "availableCreditsSentinelKey" {
                for (field, val) in parse_pb_fields(&inner_bytes) {
                    if field == 2
                        && let PbVal::Varint(v) = val
                    {
                        snap.available_credits = Some(v);
                    }
                }
            }
        }
    }

    if let Ok(raw_status) = conn.query_row::<String, _, _>(
        "SELECT value FROM ItemTable WHERE key = 'antigravityUnifiedStateSync.userStatus'",
        [],
        |r| r.get(0),
    ) && let Some(bytes) = b64_decode(&raw_status)
    {
        for (k, inner_bytes) in extract_sentinel_entries(&bytes) {
            if k != "userStatusSentinelKey" {
                continue;
            }
            for (field, val) in parse_pb_fields(&inner_bytes) {
                match (field, val) {
                    (36, PbVal::Bytes(plan_bytes)) => {
                        for (pf, pval) in parse_pb_fields(plan_bytes) {
                            if let PbVal::Bytes(b) = pval
                                && let Ok(s) = std::str::from_utf8(b)
                            {
                                if pf == 1 && !s.is_empty() {
                                    snap.plan_tier = Some(s.to_string());
                                } else if (pf == 2 || pf == 3)
                                    && snap.plan_name.is_none()
                                    && !s.is_empty()
                                {
                                    snap.plan_name = Some(s.to_string());
                                }
                            }
                        }
                    }
                    (33, PbVal::Bytes(quota_list_bytes)) => {
                        for (qf, qval) in parse_pb_fields(quota_list_bytes) {
                            if qf == 1
                                && let PbVal::Bytes(entry_bytes) = qval
                                && let Some(row) = parse_quota_entry(entry_bytes, now_sec)
                            {
                                snap.fresh_quotas.push(row);
                            }
                        }
                    }
                    _ => {}
                }
            }
        }
    }

    Some(snap)
}

fn parse_quota_entry(entry_bytes: &[u8], now_sec: i64) -> Option<CachedQuotaRow> {
    let mut label: Option<String> = None;
    let mut frac: Option<f32> = None;
    let mut reset_ts: Option<i64> = None;

    for (f, v) in parse_pb_fields(entry_bytes) {
        match (f, v) {
            (1, PbVal::Bytes(b)) => {
                if let Ok(s) = std::str::from_utf8(b) {
                    label = Some(s.to_string());
                }
            }
            (15, PbVal::Bytes(qb)) => {
                for (qf, qv) in parse_pb_fields(qb) {
                    match (qf, qv) {
                        (1, PbVal::Fixed32(raw)) => frac = Some(f32::from_bits(raw)),
                        (2, PbVal::Bytes(tb)) => {
                            for (tf, tv) in parse_pb_fields(tb) {
                                if tf == 1
                                    && let PbVal::Varint(sec) = tv
                                {
                                    reset_ts = i64::try_from(sec).ok();
                                }
                            }
                        }
                        _ => {}
                    }
                }
            }
            _ => {}
        }
    }

    let label = label?;
    let reset_sec = reset_ts?;
    // Only trust cached quota percentages when the reset window is still in the future.
    if reset_sec <= now_sec {
        return None;
    }
    let clamped = frac?.clamp(0.0, 1.0);
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
    let pct = (clamped * 100.0).round() as u8;
    let reset_at = DateTime::from_timestamp(reset_sec, 0).map(|dt| dt.to_rfc3339());
    Some(CachedQuotaRow {
        label,
        pct,
        reset_at,
    })
}

enum PbVal<'a> {
    Varint(u64),
    Fixed32(u32),
    Bytes(&'a [u8]),
}

fn read_varint(data: &[u8], pos: &mut usize) -> Option<u64> {
    let mut val = 0u64;
    let mut shift = 0u32;
    while *pos < data.len() && shift < 64 {
        let b = data[*pos];
        *pos += 1;
        val |= u64::from(b & 0x7f) << shift;
        if b & 0x80 == 0 {
            return Some(val);
        }
        shift += 7;
    }
    None
}

fn parse_pb_fields(data: &[u8]) -> Vec<(u32, PbVal<'_>)> {
    let mut out = Vec::new();
    let mut pos = 0usize;
    while pos < data.len() {
        let Some(tag) = read_varint(data, &mut pos) else {
            break;
        };
        let field = u32::try_from(tag >> 3).unwrap_or(0);
        let wire = tag & 7;
        match wire {
            0 => {
                let Some(v) = read_varint(data, &mut pos) else {
                    break;
                };
                out.push((field, PbVal::Varint(v)));
            }
            1 => {
                if pos + 8 > data.len() {
                    break;
                }
                pos += 8;
            }
            2 => {
                let Some(len_u64) = read_varint(data, &mut pos) else {
                    break;
                };
                let Ok(len) = usize::try_from(len_u64) else {
                    break;
                };
                if pos + len > data.len() {
                    break;
                }
                out.push((field, PbVal::Bytes(&data[pos..pos + len])));
                pos += len;
            }
            5 => {
                if pos + 4 > data.len() {
                    break;
                }
                let raw = u32::from_le_bytes([
                    data[pos],
                    data[pos + 1],
                    data[pos + 2],
                    data[pos + 3],
                ]);
                pos += 4;
                out.push((field, PbVal::Fixed32(raw)));
            }
            _ => break,
        }
    }
    out
}

fn extract_sentinel_entries(outer: &[u8]) -> Vec<(String, Vec<u8>)> {
    let mut out = Vec::new();
    for (f, val) in parse_pb_fields(outer) {
        if f != 1 {
            continue;
        }
        let PbVal::Bytes(entry_bytes) = val else {
            continue;
        };
        let mut key: Option<String> = None;
        let mut inner_b64: Option<String> = None;
        for (ef, eval) in parse_pb_fields(entry_bytes) {
            match (ef, eval) {
                (1, PbVal::Bytes(kb)) => {
                    if let Ok(s) = std::str::from_utf8(kb) {
                        key = Some(s.to_string());
                    }
                }
                (2, PbVal::Bytes(vb)) => {
                    for (vf, vval) in parse_pb_fields(vb) {
                        if vf == 1
                            && let PbVal::Bytes(b) = vval
                            && let Ok(s) = std::str::from_utf8(b)
                        {
                            inner_b64 = Some(s.to_string());
                        }
                    }
                }
                _ => {}
            }
        }
        if let (Some(k), Some(b64)) = (key, inner_b64)
            && let Some(decoded) = b64_decode(&b64)
        {
            out.push((k, decoded));
        }
    }
    out
}

fn b64_decode(input: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity((input.len() * 3) / 4);
    let mut buf = 0u32;
    let mut bits = 0u32;
    for b in input.bytes() {
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' | b'-' => 62,
            b'/' | b'_' => 63,
            b'=' | b'\r' | b'\n' | b' ' | b'\t' => continue,
            _ => return None,
        };
        buf = (buf << 6) | u32::from(val);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            #[allow(clippy::cast_possible_truncation)]
            out.push((buf >> bits) as u8);
        }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_model_families_and_decodes_b64_varint() {
        assert_eq!(
            canonical_model_family("gemini-4-neon-xhigh"),
            ("gemini-4-neon", "Gemini 4 Neon")
        );
        assert_eq!(
            canonical_model_family("gemini-4-hydrogen-tiered-high"),
            ("gemini-4-hydrogen", "Gemini 4 Hydrogen")
        );
        assert_eq!(
            canonical_model_family("Claude Opus 5.5 (Low)"),
            ("claude-opus-4-6-thinking", "Claude Opus 4.6 (Thinking)")
        );
        // `EDI=` is protobuf field 2 varint 50 (`0x10 0x32`).
        let bytes = b64_decode("EDI=").unwrap();
        let fields = parse_pb_fields(&bytes);
        assert_eq!(fields.len(), 1);
        assert!(matches!(fields[0], (2, PbVal::Varint(50))));
    }
}
