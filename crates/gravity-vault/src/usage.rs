use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{BufRead, BufReader};
use std::path::Path;
use std::time::{Duration, SystemTime};

use chrono::{DateTime, Utc};
use gravity_protocol::{AccountTierInfo, ModelUsageBucket, UsagePoolSummary, UsageSummaryResponse};
use memchr::memmem;
use rusqlite::{Connection, OpenFlags};
use serde_json::Value;

use crate::db::VaultRoots;

const WINDOW_5H_SECS: i64 = 5 * 3600;
const WINDOW_7D_SECS: i64 = 7 * 24 * 3600;

/// Computes live Antigravity usage telemetry across Antigravity's two quota pools
/// (`Gemini Models` and `Claude and GPT models`) and two windows (`5h` rolling + `Weekly` 7-day).
/// Prefers the live `AccountTierInfo` from ACP (`_meta.antigravity.tier`) over any cached local value.
pub fn collect_usage_summary(
    roots: Option<&VaultRoots>,
    live_tier: Option<&AccountTierInfo>,
) -> UsageSummaryResponse {
    let now = Utc::now();
    let cutoff_rolling_5h = now.timestamp() - WINDOW_5H_SECS;
    let cutoff_weekly_7d = now.timestamp() - WINDOW_7D_SECS;

    let mut resp = UsageSummaryResponse {
        computed_at: now.to_rfc3339(),
        ..UsageSummaryResponse::default()
    };

    let mut gemini_pool = UsagePoolSummary {
        pool_id: "gemini".to_string(),
        label: "Gemini Models".to_string(),
        ..UsagePoolSummary::default()
    };
    let mut claude_gpt_pool = UsagePoolSummary {
        pool_id: "claude_gpt".to_string(),
        label: "Claude and GPT models".to_string(),
        ..UsagePoolSummary::default()
    };
    let mut buckets: BTreeMap<String, ModelUsageBucket> = BTreeMap::new();

    if let Some(plan) = read_antigravity_plan_and_credits(now.timestamp()) {
        resp.plan_name = plan.plan_name;
        resp.plan_tier = plan.plan_tier;
        resp.available_credits = plan.available_credits;
        for q in plan.fresh_quotas {
            resp.cloud_quota_available = true;
            let (key, display, pool_id) = classify_model_family(&q.label);
            let entry = buckets
                .entry(key.clone())
                .or_insert_with(|| ModelUsageBucket {
                    model_key: key,
                    display_name: display,
                    pool_id: pool_id.to_string(),
                    ..ModelUsageBucket::default()
                });
            entry.cached_quota_pct = Some(q.pct);
            entry.quota_reset_at.clone_from(&q.reset_at);

            let target_pool = if pool_id == "claude_gpt" {
                &mut claude_gpt_pool
            } else {
                &mut gemini_pool
            };
            if target_pool.quota_pct_5h.is_none() {
                target_pool.quota_pct_5h = Some(q.pct);
                target_pool.reset_at_5h = q.reset_at;
            }
        }
    }

    // Live ACP `_meta.antigravity.tier` always supersedes stale local IDE cache.
    if let Some(tier) = live_tier {
        resp.plan_name = Some(tier.name.clone());
        resp.plan_tier = Some(tier.id.clone());
    }

    if let Some(r) = roots {
        for root in [&r.app_root, &r.cli_root] {
            scan_brain_transcripts(root, cutoff_rolling_5h, cutoff_weekly_7d, &mut buckets);
        }
    }

    let mut models: Vec<ModelUsageBucket> = buckets.into_values().collect();
    models.sort_by(|a, b| {
        b.calls_5h
            .cmp(&a.calls_5h)
            .then_with(|| b.output_tokens_5h.cmp(&a.output_tokens_5h))
            .then_with(|| b.calls_7d.cmp(&a.calls_7d))
            .then_with(|| a.display_name.cmp(&b.display_name))
    });

    for m in &models {
        resp.total_calls_5h += m.calls_5h;
        resp.total_input_5h += m.input_tokens_5h;
        resp.total_cached_5h += m.cached_tokens_5h;
        resp.total_output_5h += m.output_tokens_5h;
        resp.total_calls_7d += m.calls_7d;
        resp.total_input_7d += m.input_tokens_7d;
        resp.total_cached_7d += m.cached_tokens_7d;
        resp.total_output_7d += m.output_tokens_7d;

        let target = if m.pool_id == "claude_gpt" {
            &mut claude_gpt_pool
        } else {
            &mut gemini_pool
        };
        target.calls_5h += m.calls_5h;
        target.input_tokens_5h += m.input_tokens_5h;
        target.cached_tokens_5h += m.cached_tokens_5h;
        target.output_tokens_5h += m.output_tokens_5h;
        target.calls_7d += m.calls_7d;
        target.input_tokens_7d += m.input_tokens_7d;
        target.cached_tokens_7d += m.cached_tokens_7d;
        target.output_tokens_7d += m.output_tokens_7d;
    }

    resp.pools = vec![gemini_pool, claude_gpt_pool];
    resp.models = models;
    resp
}

fn scan_brain_transcripts(
    root: &Path,
    cutoff_rolling_5h: i64,
    cutoff_weekly_7d: i64,
    buckets: &mut BTreeMap<String, ModelUsageBucket>,
) {
    let brain_dir = root.join("brain");
    let Ok(entries) = fs::read_dir(&brain_dir) else {
        return;
    };
    let mtime_cutoff = SystemTime::now()
        .checked_sub(Duration::from_hours(7 * 24 + 2))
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
            if ts_sec < cutoff_weekly_7d {
                continue;
            }

            let in_tok = val.get("input_tokens").and_then(Value::as_u64).unwrap_or(0);
            let cache_tok = val
                .get("cache_read_tokens")
                .and_then(Value::as_u64)
                .unwrap_or(0);
            let out_tok = val
                .get("output_tokens")
                .and_then(Value::as_u64)
                .unwrap_or(0);

            let (key, display, pool_id) = classify_model_family(model_raw);
            let bucket = buckets
                .entry(key.clone())
                .or_insert_with(|| ModelUsageBucket {
                    model_key: key,
                    display_name: display,
                    pool_id: pool_id.to_string(),
                    ..ModelUsageBucket::default()
                });
            bucket.calls_7d += 1;
            bucket.input_tokens_7d += in_tok;
            bucket.cached_tokens_7d += cache_tok;
            bucket.output_tokens_7d += out_tok;

            if ts_sec >= cutoff_rolling_5h {
                bucket.calls_5h += 1;
                bucket.input_tokens_5h += in_tok;
                bucket.cached_tokens_5h += cache_tok;
                bucket.output_tokens_5h += out_tok;
            }
        }
    }
}

/// Dynamically strips effort/tiered suffixes from ANY raw transcript model identifier
/// into `(base_key, human_display_name, pool_id)` without hardcoding specific model names.
pub(crate) fn classify_model_family(raw: &str) -> (String, String, &'static str) {
    let trimmed = raw.trim();
    let lower = trimmed.to_ascii_lowercase();
    let pool_id = if lower.contains("claude") || lower.contains("gpt") || lower.contains("openai") {
        "claude_gpt"
    } else {
        "gemini"
    };

    // Strip common effort/tiered suffixes generically for Gemini/dynamic model slugs.
    let mut base = lower.as_str();
    if pool_id == "gemini" {
        for suffix in [
            "-tiered-xhigh",
            "-tiered-high",
            "-tiered-medium",
            "-tiered-low",
            "-xhigh",
            "-high",
            "-medium",
            "-low",
        ] {
            if let Some(stripped) = base.strip_suffix(suffix) {
                base = stripped;
                break;
            }
        }
    }

    let display = prettify_model_slug(base, trimmed);
    (base.to_string(), display, pool_id)
}

fn prettify_model_slug(base: &str, original: &str) -> String {
    if original.contains(' ') {
        return original.to_string();
    }
    base.split('-')
        .filter(|part| !part.is_empty())
        .map(|part| match part {
            "gpt" => "GPT".to_string(),
            "oss" => "OSS".to_string(),
            "120b" => "120B".to_string(),
            other => {
                let mut chars = other.chars();
                match chars.next() {
                    Some(first) => {
                        let mut s = first.to_uppercase().to_string();
                        s.push_str(chars.as_str());
                        s
                    }
                    None => String::new(),
                }
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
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
                let raw =
                    u32::from_le_bytes([data[pos], data[pos + 1], data[pos + 2], data[pos + 3]]);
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
    fn classifies_any_dynamic_model_into_antigravity_pools() {
        assert_eq!(
            classify_model_family("gemini-4-neon-xhigh"),
            ("gemini-4-neon".into(), "Gemini 4 Neon".into(), "gemini")
        );
        assert_eq!(
            classify_model_family("gemini-5-quantum-tiered-high"),
            (
                "gemini-5-quantum".into(),
                "Gemini 5 Quantum".into(),
                "gemini"
            )
        );
        assert_eq!(
            classify_model_family("claude-opus-4-6-thinking"),
            (
                "claude-opus-4-6-thinking".into(),
                "Claude Opus 4 6 Thinking".into(),
                "claude_gpt"
            )
        );
        let bytes = b64_decode("EDI=").unwrap();
        let fields = parse_pb_fields(&bytes);
        assert_eq!(fields.len(), 1);
        assert!(matches!(fields[0], (2, PbVal::Varint(50))));
    }
}
