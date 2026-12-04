use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;

use clap::Parser;
use futures_util::{SinkExt, StreamExt};
use gravity_adapter::{AgentAdapter, AntigravityAcpAdapter, discover_agy_binary};
use gravity_core::HubRuntime;
use gravity_protocol::{ClientWsMessage, HubEvent, HubEventPayload};
use gravity_server::{AppState, AuthConfig, IosInstallerState, NetworkInfo, build_router};
use gravity_vault::{VaultRoots, read_transcript_file, scan_all_sessions};
use serde::Serialize;
use sysinfo::{Pid, ProcessesToUpdate, System};
use tokio::sync::mpsc;
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::Message as WsMsg;

#[derive(Debug, Parser)]
#[command(name = "gravity-harness", about = "GravityHub audit & benchmark suite")]
struct Args {
    /// Run full suite including local Vault & live agy ACP benchmarks
    #[arg(long)]
    all: bool,
    /// CI-safe mode (synthetic fixtures only, no local ~/.gemini or agy required)
    #[arg(long)]
    ci: bool,
    /// Optional path to write JSON benchmark receipt
    #[arg(long, default_value = "harness/results/latest-benchmark.json")]
    out: PathBuf,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct LatencySummary {
    runs: usize,
    p50_ms: f64,
    p95_ms: f64,
    min_ms: f64,
    max_ms: f64,
    error_count: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ComplianceReport {
    passed: bool,
    unauth_http_rejected: bool,
    bad_token_rejected: bool,
    unauth_ws_rejected: bool,
    path_traversal_rejected: bool,
    pair_cookie_httponly: bool,
    zero_unsafe_in_crates: bool,
    failures: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct VaultBenchReport {
    dataset_sessions: usize,
    dataset_transcript_files: usize,
    dataset_total_bytes: u64,
    lines_total: u64,
    lines_parsed: u64,
    parse_errors: u64,
    parse_success_rate_pct: f64,
    summary_scan: LatencySummary,
    transcript_parse: LatencySummary,
    throughput_mb_per_sec: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct WsRelayBenchReport {
    messages_sent: usize,
    messages_received: usize,
    dropped_messages: usize,
    replay_verified: bool,
    e2e_wall_ms: f64,
    throughput_msgs_per_sec: f64,
    per_msg_p50_us: f64,
    per_msg_p95_us: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AcpBenchReport {
    agy_available: bool,
    agy_version: Option<String>,
    session_list_count: usize,
    init_and_list_ms: f64,
    resume_session_id: Option<String>,
    resume_ms: Option<f64>,
    error_count: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct HardwareInfo {
    os: String,
    arch: String,
    cpu_cores: usize,
    process_rss_mb: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct FanoutBenchReport {
    subscribers: usize,
    events_published: usize,
    total_deliveries: usize,
    dropped: usize,
    wall_ms: f64,
    deliveries_per_sec: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct CacheBenchReport {
    session_id: String,
    items_loaded: usize,
    cold_ms: f64,
    warm_p50_ms: f64,
    speedup_x: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ScaleJsonlBenchReport {
    lines: u64,
    bytes: u64,
    parse_ms: f64,
    throughput_mb_per_sec: f64,
    parse_errors: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct FullHarnessReport {
    timestamp: String,
    mode: String,
    hardware: HardwareInfo,
    compliance: ComplianceReport,
    vault_bench: Option<VaultBenchReport>,
    cache_bench: Option<CacheBenchReport>,
    scale_jsonl_bench: ScaleJsonlBenchReport,
    fanout_bench: FanoutBenchReport,
    ws_relay_bench: WsRelayBenchReport,
    acp_bench: Option<AcpBenchReport>,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args = Args::parse();
    let run_local = args.all || !args.ci;

    let compliance = run_compliance_audit().await?;
    let ws_relay_bench = run_ws_relay_benchmark().await?;
    let fanout_bench = run_zero_copy_fanout_benchmark().await;
    let scale_jsonl_bench = run_scale_jsonl_benchmark()?;
    let vault_bench = if run_local {
        run_vault_benchmark()
    } else {
        None
    };
    let cache_bench = if run_local {
        run_session_cache_benchmark().await
    } else {
        None
    };
    let acp_bench = if run_local {
        Some(run_acp_benchmark().await)
    } else {
        None
    };

    let hardware = collect_hardware_info();
    let report = FullHarnessReport {
        timestamp: chrono::Utc::now().to_rfc3339(),
        mode: if args.ci { "ci" } else { "full-local" }.to_string(),
        hardware,
        compliance,
        vault_bench,
        cache_bench,
        scale_jsonl_bench,
        fanout_bench,
        ws_relay_bench,
        acp_bench,
    };

    let json = serde_json::to_string_pretty(&report)?;
    println!("{json}");

    if let Some(parent) = args.out.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    std::fs::write(&args.out, format!("{json}\n"))?;

    if !report.compliance.passed {
        eprintln!("COMPLIANCE AUDIT FAILED: {:?}", report.compliance.failures);
        std::process::exit(1);
    }
    if report.ws_relay_bench.dropped_messages > 0 || !report.ws_relay_bench.replay_verified {
        eprintln!("WS RELAY BENCHMARK FAILED INTEGRITY CHECK");
        std::process::exit(1);
    }
    Ok(())
}

async fn run_compliance_audit() -> Result<ComplianceReport, Box<dyn std::error::Error>> {
    let tmp = tempfile::tempdir()?;
    let db_path = tmp.path().join("state.db");
    let runtime = HubRuntime::start(&db_path, None, None, None).await?;
    let token = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".to_string();
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await?;
    let addr = listener.local_addr()?;
    let state = AppState {
        runtime,
        auth: AuthConfig::from_token(token.clone()),
        network: NetworkInfo::from_bind(addr, None),
        ios_installer: IosInstallerState::new(tmp.path().to_path_buf()),
        cloud_relay: gravity_server::relay_client::CloudRelayState::new(
            tmp.path().to_path_buf(),
            None,
            None,
        ),
        desktop_bridge: Arc::new(gravity_server::desktop_bridge::HttpDesktopBridge::new(
            tmp.path().to_path_buf(),
            PathBuf::from("nekohub"),
        )),
    };
    let server = tokio::spawn(async move {
        let _ = axum::serve(listener, build_router(state)).await;
    });

    let client = reqwest::Client::new();
    let base = format!("http://{addr}");
    let mut failures = Vec::new();

    // 1. Unauthenticated HTTP rejected
    let r1 = client.get(format!("{base}/api/projects")).send().await?;
    let unauth_http_rejected = r1.status() == reqwest::StatusCode::UNAUTHORIZED;
    if !unauth_http_rejected {
        failures.push(format!(
            "expected 401 on /api/projects, got {}",
            r1.status()
        ));
    }

    // 2. Bad token rejected
    let r2 = client
        .get(format!("{base}/api/projects"))
        .bearer_auth("wrong-token")
        .send()
        .await?;
    let bad_token_rejected = r2.status() == reqwest::StatusCode::UNAUTHORIZED;
    if !bad_token_rejected {
        failures.push(format!("expected 401 on bad token, got {}", r2.status()));
    }

    // 3. Unauthenticated WS rejected
    let ws_err = connect_async(format!("ws://{addr}/ws")).await;
    let unauth_ws_rejected = ws_err.is_err();
    if !unauth_ws_rejected {
        failures.push("unauthenticated WS connection unexpectedly succeeded".into());
    }

    // 4. Pairing sets HttpOnly cookie and grants access
    let pair_resp = client
        .post(format!("{base}/api/auth/pair"))
        .json(&serde_json::json!({ "token": token }))
        .send()
        .await?;
    let set_cookie = pair_resp
        .headers()
        .get(reqwest::header::SET_COOKIE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    let pair_cookie_httponly = pair_resp.status().is_success()
        && set_cookie.contains("HttpOnly")
        && (set_cookie.contains("SameSite=Lax") || set_cookie.contains("SameSite=Strict"));
    if !pair_cookie_httponly {
        failures.push(format!(
            "pair cookie missing HttpOnly/SameSite: {set_cookie}"
        ));
    }

    // 5. Path traversal session ID rejected
    let trav = client
        .get(format!("{base}/api/sessions/..%2Fsecret"))
        .bearer_auth(&token)
        .send()
        .await?;
    let path_traversal_rejected = trav.status() == reqwest::StatusCode::BAD_REQUEST
        || trav.status() == reqwest::StatusCode::NOT_FOUND;
    if !path_traversal_rejected {
        failures.push(format!("path traversal returned {}", trav.status()));
    }

    // 6. Zero `unsafe` in workspace crates/
    let zero_unsafe_in_crates = scan_dir_for_unsafe(Path::new("crates"));
    if !zero_unsafe_in_crates {
        failures.push("found `unsafe` keyword inside crates/".into());
    }

    server.abort();

    Ok(ComplianceReport {
        passed: failures.is_empty(),
        unauth_http_rejected,
        bad_token_rejected,
        unauth_ws_rejected,
        path_traversal_rejected,
        pair_cookie_httponly,
        zero_unsafe_in_crates,
        failures,
    })
}

async fn run_ws_relay_benchmark() -> Result<WsRelayBenchReport, Box<dyn std::error::Error>> {
    let tmp = tempfile::tempdir()?;
    let db_path = tmp.path().join("state.db");
    let runtime = HubRuntime::start(&db_path, None, None, None).await?;
    let token = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210".to_string();
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await?;
    let addr = listener.local_addr()?;
    let state = AppState {
        runtime: Arc::clone(&runtime),
        auth: AuthConfig::from_token(token.clone()),
        network: NetworkInfo::from_bind(addr, None),
        ios_installer: IosInstallerState::new(tmp.path().to_path_buf()),
        cloud_relay: gravity_server::relay_client::CloudRelayState::new(
            tmp.path().to_path_buf(),
            None,
            None,
        ),
        desktop_bridge: Arc::new(gravity_server::desktop_bridge::HttpDesktopBridge::new(
            tmp.path().to_path_buf(),
            PathBuf::from("nekohub"),
        )),
    };
    let server = tokio::spawn(async move {
        let _ = axum::serve(listener, build_router(state)).await;
    });

    let (mut ws, _) = connect_async(format!("ws://{addr}/ws?token={token}")).await?;
    let total = 500usize;
    let mut rtt_us = Vec::with_capacity(total);
    let wall_start = Instant::now();
    let mut received = 0usize;

    for _ in 0..total {
        let t0 = Instant::now();
        let ping = serde_json::to_string(&ClientWsMessage::Ping)?;
        ws.send(WsMsg::Text(ping.into())).await?;
        if let Some(Ok(WsMsg::Text(reply))) = ws.next().await
            && let Ok(ev) = serde_json::from_str::<HubEvent>(&reply)
            && matches!(ev.payload, HubEventPayload::Pong { .. })
        {
            received += 1;
            rtt_us.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        }
    }
    let e2e_wall_ms = wall_start.elapsed().as_secs_f64() * 1000.0;
    let _ = ws.close(None).await;

    // Verify EventBus ring-buffer replay on reconnect
    let bus = gravity_core::EventBus::new();
    let first = bus
        .emit(
            Some("bench-sess".into()),
            HubEventPayload::AssistantDelta {
                text: "tok-1".into(),
                is_thought: false,
            },
        )
        .await;
    for i in 2..=10 {
        bus.emit(
            Some("bench-sess".into()),
            HubEventPayload::AssistantDelta {
                text: format!("tok-{i}"),
                is_thought: false,
            },
        )
        .await;
    }
    let missed = bus.replay_since("bench-sess", first.seq).await;
    let replay_verified = missed.len() == 9;

    server.abort();

    rtt_us.sort_by(f64::total_cmp);
    let p50_us = percentile(&rtt_us, 0.50);
    let p95_us = percentile(&rtt_us, 0.95);
    let throughput = if e2e_wall_ms > 0.0 {
        (received as f64) / (e2e_wall_ms / 1000.0)
    } else {
        0.0
    };

    Ok(WsRelayBenchReport {
        messages_sent: total,
        messages_received: received,
        dropped_messages: total.saturating_sub(received),
        replay_verified,
        e2e_wall_ms: round2(e2e_wall_ms),
        throughput_msgs_per_sec: round2(throughput),
        per_msg_p50_us: round2(p50_us),
        per_msg_p95_us: round2(p95_us),
    })
}

fn run_vault_benchmark() -> Option<VaultBenchReport> {
    let roots = VaultRoots::discover_default()?;
    if !roots.app_root.is_dir() && !roots.cli_root.is_dir() {
        return None;
    }

    // 1. Summary scan (11 repeated runs)
    let mut scan_ms = Vec::with_capacity(11);
    let mut scan_errors = 0u64;
    let mut session_count = 0usize;
    for _ in 0..11 {
        let t0 = Instant::now();
        match scan_all_sessions(&roots) {
            Ok(list) => {
                session_count = list.len();
                scan_ms.push(t0.elapsed().as_secs_f64() * 1000.0);
            }
            Err(_) => scan_errors += 1,
        }
    }

    // 2. Full JSONL transcript parse across ALL real local Antigravity transcripts (7 runs)
    let mut transcript_files = Vec::new();
    for root in [&roots.app_root, &roots.cli_root] {
        let brain = root.join("brain");
        if let Ok(entries) = std::fs::read_dir(&brain) {
            for entry in entries.flatten() {
                let p = entry
                    .path()
                    .join(".system_generated")
                    .join("logs")
                    .join("transcript.jsonl");
                if p.is_file() {
                    transcript_files.push(p);
                }
            }
        }
    }

    let mut parse_ms = Vec::with_capacity(7);
    let mut total_bytes = 0u64;
    let mut lines_total = 0u64;
    let mut lines_parsed = 0u64;
    let mut parse_errors = 0u64;
    let mut io_errors = 0u64;

    for run_idx in 0..7 {
        let t0 = Instant::now();
        let mut bytes_this_run = 0u64;
        let mut lt = 0u64;
        let mut lp = 0u64;
        let mut pe = 0u64;
        for f in &transcript_files {
            match read_transcript_file(f, 0) {
                Ok(chunk) => {
                    bytes_this_run += chunk.stats.bytes_read;
                    lt += chunk.stats.lines_total;
                    lp += chunk.stats.lines_parsed;
                    pe += chunk.stats.parse_errors;
                }
                Err(_) => io_errors += 1,
            }
        }
        parse_ms.push(t0.elapsed().as_secs_f64() * 1000.0);
        if run_idx == 0 {
            total_bytes = bytes_this_run;
            lines_total = lt;
            lines_parsed = lp;
            parse_errors = pe;
        }
    }

    let summary_scan = summarize_latencies(&mut scan_ms, scan_errors);
    let transcript_parse = summarize_latencies(&mut parse_ms, io_errors);
    let throughput = if transcript_parse.p50_ms > 0.0 {
        (total_bytes as f64 / (1024.0 * 1024.0)) / (transcript_parse.p50_ms / 1000.0)
    } else {
        0.0
    };
    let success_rate = if lines_total > 0 {
        (lines_parsed as f64 / lines_total as f64) * 100.0
    } else {
        100.0
    };

    Some(VaultBenchReport {
        dataset_sessions: session_count,
        dataset_transcript_files: transcript_files.len(),
        dataset_total_bytes: total_bytes,
        lines_total,
        lines_parsed,
        parse_errors,
        parse_success_rate_pct: round2(success_rate),
        summary_scan,
        transcript_parse,
        throughput_mb_per_sec: round2(throughput),
    })
}

async fn run_acp_benchmark() -> AcpBenchReport {
    let Some(bin) = discover_agy_binary(None) else {
        return AcpBenchReport {
            agy_available: false,
            agy_version: None,
            session_list_count: 0,
            init_and_list_ms: 0.0,
            resume_session_id: None,
            resume_ms: None,
            error_count: 0,
        };
    };

    let (tx, mut rx) = mpsc::channel(128);
    tokio::spawn(async move { while rx.recv().await.is_some() {} });
    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    let adapter = AntigravityAcpAdapter::new(bin, cwd.clone(), tx);

    let t0 = Instant::now();
    let list_res = adapter.list_sessions().await;
    let init_and_list_ms = t0.elapsed().as_secs_f64() * 1000.0;
    let agy_version = adapter.version().await;

    let mut error_count = 0u64;
    let mut resume_session_id = None;
    let mut resume_ms = None;

    let session_list_count = if let Ok(list) = list_res {
        if let Some(first) = list.first() {
            let target_cwd = first
                .project_path
                .as_deref()
                .map(PathBuf::from)
                .filter(|p| p.is_dir())
                .unwrap_or(cwd);
            let tr = Instant::now();
            match adapter.resume_session(&first.id, &target_cwd).await {
                Ok(_) => {
                    resume_session_id = Some(first.id.clone());
                    resume_ms = Some(round2(tr.elapsed().as_secs_f64() * 1000.0));
                }
                Err(_) => error_count += 1,
            }
        }
        list.len()
    } else {
        error_count += 1;
        0
    };

    AcpBenchReport {
        agy_available: true,
        agy_version,
        session_list_count,
        init_and_list_ms: round2(init_and_list_ms),
        resume_session_id,
        resume_ms,
        error_count,
    }
}

async fn run_zero_copy_fanout_benchmark() -> FanoutBenchReport {
    let bus = Arc::new(gravity_core::EventBus::new());
    let subscribers = 25usize;
    let events_published = 1000usize;
    let mut handles = Vec::with_capacity(subscribers);

    for _ in 0..subscribers {
        let mut rx = bus.subscribe();
        handles.push(tokio::spawn(async move {
            let mut count = 0usize;
            while count < events_published {
                match rx.recv().await {
                    Ok(ev) => {
                        if !ev.json.is_empty() {
                            count += 1;
                        }
                    }
                    Err(_) => break,
                }
            }
            count
        }));
    }

    let t0 = Instant::now();
    for i in 0..events_published {
        bus.emit(
            Some("fanout-bench".into()),
            HubEventPayload::AssistantDelta {
                text: format!("chunk-{i} with streaming markdown payload "),
                is_thought: false,
            },
        )
        .await;
    }

    let mut total_deliveries = 0usize;
    for h in handles {
        total_deliveries += h.await.unwrap_or(0);
    }
    let wall_ms = t0.elapsed().as_secs_f64() * 1000.0;
    let expected = subscribers * events_published;
    let deliveries_per_sec = if wall_ms > 0.0 {
        (total_deliveries as f64) / (wall_ms / 1000.0)
    } else {
        0.0
    };

    FanoutBenchReport {
        subscribers,
        events_published,
        total_deliveries,
        dropped: expected.saturating_sub(total_deliveries),
        wall_ms: round2(wall_ms),
        deliveries_per_sec: round2(deliveries_per_sec),
    }
}

async fn run_session_cache_benchmark() -> Option<CacheBenchReport> {
    let roots = VaultRoots::discover_default()?;
    let tmp = tempfile::tempdir().ok()?;
    let db_path = tmp.path().join("state.db");
    let runtime = HubRuntime::start(&db_path, Some(roots.clone()), None, None)
        .await
        .ok()?;
    let projects = runtime.list_projects().await;

    // Pick the real session with the largest transcript file on disk
    let mut best: Option<(String, u64)> = None;
    for g in projects {
        for s in g.sessions {
            if let Some(p) = roots.transcript_path(&s.id)
                && let Ok(meta) = std::fs::metadata(p)
                && best.as_ref().is_none_or(|(_, len)| meta.len() > *len)
            {
                best = Some((s.id, meta.len()));
            }
        }
    }
    let (sid, _) = best?;

    let t_cold = Instant::now();
    let detail = runtime.get_session_detail(&sid).await.ok()?;
    let cold_ms = t_cold.elapsed().as_secs_f64() * 1000.0;

    let mut warm_samples = Vec::with_capacity(11);
    for _ in 0..11 {
        let t = Instant::now();
        let _ = runtime.get_session_detail(&sid).await.ok()?;
        warm_samples.push(t.elapsed().as_secs_f64() * 1000.0);
    }
    warm_samples.sort_by(f64::total_cmp);
    let warm_p50_ms = percentile(&warm_samples, 0.50);
    let speedup_x = if warm_p50_ms > 0.0 {
        cold_ms / warm_p50_ms
    } else {
        0.0
    };

    Some(CacheBenchReport {
        session_id: sid,
        items_loaded: detail.items.len(),
        cold_ms: round2(cold_ms),
        warm_p50_ms: round2(warm_p50_ms),
        speedup_x: round2(speedup_x),
    })
}

fn run_scale_jsonl_benchmark() -> Result<ScaleJsonlBenchReport, Box<dyn std::error::Error>> {
    use std::io::Write;
    let mut tmp = tempfile::NamedTempFile::new()?;
    let total_lines = 10_000u64;
    for i in 0..total_lines {
        if i % 5 == 0 {
            writeln!(
                tmp,
                r#"{{"step_index":{i},"source":"USER_EXPLICIT","type":"USER_INPUT","created_at":"2026-11-26T00:00:00Z","content":"<USER_REQUEST>\nScale test prompt #{i} verifying sustained streaming performance.\n</USER_REQUEST>"}}"#
            )?;
        } else {
            writeln!(
                tmp,
                r#"{{"step_index":{i},"source":"MODEL","type":"PLANNER_RESPONSE","created_at":"2026-11-26T00:00:01Z","model":"gemini-4-neon-xhigh","thinking":"Evaluating step {i} across files and tests.","input_tokens":4200,"output_tokens":380,"tool_calls":[{{"name":"edit_file","args":{{"Path":"\"src/module_{i}.rs\"","Target":"\"old_{i}\"","Replacement":"\"new_{i}\""}}}}],"content":"Completed batch operation #{i} with zero regressions."}}"#
            )?;
        }
    }
    tmp.flush()?;

    let t0 = Instant::now();
    let chunk = read_transcript_file(tmp.path(), 0)?;
    let parse_ms = t0.elapsed().as_secs_f64() * 1000.0;
    let mb = chunk.stats.bytes_read as f64 / (1024.0 * 1024.0);
    let throughput = if parse_ms > 0.0 {
        mb / (parse_ms / 1000.0)
    } else {
        0.0
    };

    Ok(ScaleJsonlBenchReport {
        lines: chunk.stats.lines_parsed,
        bytes: chunk.stats.bytes_read,
        parse_ms: round2(parse_ms),
        throughput_mb_per_sec: round2(throughput),
        parse_errors: chunk.stats.parse_errors,
    })
}

fn collect_hardware_info() -> HardwareInfo {
    let mut sys = System::new_all();
    let pid = Pid::from_u32(std::process::id());
    sys.refresh_processes(ProcessesToUpdate::Some(&[pid]), true);
    let rss_bytes = sys.process(pid).map_or(0, sysinfo::Process::memory);
    HardwareInfo {
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        cpu_cores: std::thread::available_parallelism().map_or(1, std::num::NonZeroUsize::get),
        process_rss_mb: round2(rss_bytes as f64 / (1024.0 * 1024.0)),
    }
}

fn summarize_latencies(samples: &mut [f64], error_count: u64) -> LatencySummary {
    samples.sort_by(f64::total_cmp);
    LatencySummary {
        runs: samples.len(),
        p50_ms: round2(percentile(samples, 0.50)),
        p95_ms: round2(percentile(samples, 0.95)),
        min_ms: round2(samples.first().copied().unwrap_or(0.0)),
        max_ms: round2(samples.last().copied().unwrap_or(0.0)),
        error_count,
    }
}

fn percentile(sorted: &[f64], p: f64) -> f64 {
    if sorted.is_empty() {
        return 0.0;
    }
    let idx = ((sorted.len() - 1) as f64 * p).round() as usize;
    sorted[idx.min(sorted.len() - 1)]
}

fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

fn scan_dir_for_unsafe(dir: &Path) -> bool {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return true;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            if !scan_dir_for_unsafe(&p) {
                return false;
            }
        } else if p.extension().and_then(|e| e.to_str()) == Some("rs")
            && let Ok(src) = std::fs::read_to_string(&p)
            && (src.contains("unsafe {") || src.contains("unsafe fn "))
        {
            return false;
        }
    }
    true
}
