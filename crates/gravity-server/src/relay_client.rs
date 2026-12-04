use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use axum::Router;
use axum::body::{Body, to_bytes};
use axum::http::{HeaderName, HeaderValue, Method, Request};
use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use tokio::sync::{Mutex, mpsc};
use tokio_tungstenite::tungstenite::Message as WsMsg;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tower::ServiceExt;
use tracing::{info, warn};

const MAX_RELAY_BODY_BYTES: usize = 24 * 1024 * 1024;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelayConfig {
    pub relay_url: String,
    pub device_id: String,
    pub device_token: String,
    pub device_name: String,
}

impl RelayConfig {
    pub fn file_path(data_root: &Path) -> PathBuf {
        data_root.join("relay.json")
    }

    pub fn load(data_root: &Path) -> Option<Self> {
        let raw = std::fs::read_to_string(Self::file_path(data_root)).ok()?;
        let parsed: Self = serde_json::from_str(&raw).ok()?;
        if parsed.relay_url.trim().is_empty()
            || parsed.device_id.trim().is_empty()
            || parsed.device_token.trim().is_empty()
        {
            return None;
        }
        Some(parsed)
    }

    pub fn save(&self, data_root: &Path) -> std::io::Result<PathBuf> {
        std::fs::create_dir_all(data_root)?;
        let path = Self::file_path(data_root);
        let content = serde_json::to_string_pretty(self)
            .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
        std::fs::write(&path, format!("{content}\n"))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
        }
        Ok(path)
    }

    pub fn remove(data_root: &Path) -> std::io::Result<bool> {
        let path = Self::file_path(data_root);
        if path.exists() {
            std::fs::remove_file(path)?;
            Ok(true)
        } else {
            Ok(false)
        }
    }

    #[must_use]
    pub fn agent_ws_url(&self) -> String {
        let base = self.relay_url.trim_end_matches('/');
        let ws_base = if let Some(rest) = base.strip_prefix("https://") {
            format!("wss://{rest}")
        } else if let Some(rest) = base.strip_prefix("http://") {
            format!("ws://{rest}")
        } else {
            base.to_string()
        };
        format!("{ws_base}/agent?device_id={}", self.device_id)
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeviceCodeResponse {
    code: String,
    poll_secret: String,
    verification_url: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PollResponse {
    status: String,
    device_id: Option<String>,
    device_token: Option<String>,
    device_name: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
#[allow(clippy::struct_field_names)]
struct SetupRedeemResponse {
    device_id: String,
    device_token: String,
    device_name: String,
}

/// Non-interactive 1-line setup key redemption (`nekohub connect --key <key> --relay <url>`).
pub async fn run_setup_key_connect(
    relay_url: &str,
    setup_key: &str,
    device_name: Option<String>,
    data_root: &Path,
) -> Result<RelayConfig, Box<dyn std::error::Error>> {
    let base = relay_url.trim().trim_end_matches('/').to_string();
    let name = device_name
        .filter(|s| !s.trim().is_empty())
        .or_else(|| std::env::var("COMPUTERNAME").ok())
        .or_else(|| std::env::var("HOSTNAME").ok())
        .unwrap_or_else(|| "My Computer".to_string());

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .build()?;

    let resp = client
        .post(format!("{base}/api/relay/setup-key/redeem"))
        .json(&serde_json::json!({
            "key": setup_key.trim(),
            "deviceName": name,
            "os": std::env::consts::OS,
            "arch": std::env::consts::ARCH,
            "version": env!("CARGO_PKG_VERSION"),
        }))
        .send()
        .await?;

    if !resp.status().is_success() {
        let code = resp.status().as_u16();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Relay setup key rejected (HTTP {code}): {body}").into());
    }
    let redeemed: SetupRedeemResponse = resp.json().await?;
    let cfg = RelayConfig {
        relay_url: base,
        device_id: redeemed.device_id,
        device_token: redeemed.device_token,
        device_name: redeemed.device_name,
    };
    let saved_path = cfg.save(data_root)?;
    println!(
        "Connected to NekoHub Cloud Relay as \"{}\"!",
        cfg.device_name
    );
    println!("Saved credentials : {}", saved_path.display());
    println!("Remote URL        : {}/d/{}/", cfg.relay_url, cfg.device_id);
    Ok(cfg)
}

/// Interactive 6-character Device Code pairing flow (`nekohub login --relay <url>`).
pub async fn run_device_login(
    relay_url: &str,
    device_name: Option<String>,
    data_root: &Path,
) -> Result<RelayConfig, Box<dyn std::error::Error>> {
    let base = relay_url.trim().trim_end_matches('/').to_string();
    let name = device_name
        .filter(|s| !s.trim().is_empty())
        .or_else(|| std::env::var("COMPUTERNAME").ok())
        .or_else(|| std::env::var("HOSTNAME").ok())
        .unwrap_or_else(|| "My Computer".to_string());

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .build()?;

    let resp = client
        .post(format!("{base}/api/relay/device-codes"))
        .json(&serde_json::json!({
            "deviceName": name,
            "os": std::env::consts::OS,
            "arch": std::env::consts::ARCH,
            "version": env!("CARGO_PKG_VERSION"),
        }))
        .send()
        .await?;

    if !resp.status().is_success() {
        let code = resp.status().as_u16();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Relay refused device code (HTTP {code}): {body}").into());
    }
    let created: DeviceCodeResponse = resp.json().await?;

    println!();
    println!("============================================================");
    println!(" Connect this computer to NekoHub Cloud Relay");
    println!(" 1. Open : {}", created.verification_url);
    println!(" 2. Code : {}", created.code);
    println!("============================================================");
    println!("Waiting for approval in your browser (expires in 10 min)...");

    open_browser_best_effort(&created.verification_url);

    for _ in 0..300 {
        tokio::time::sleep(Duration::from_secs(2)).await;
        let poll = client
            .post(format!("{base}/api/relay/device-codes/poll"))
            .json(&serde_json::json!({
                "code": created.code,
                "pollSecret": created.poll_secret,
            }))
            .send()
            .await;

        let Ok(resp) = poll else { continue };
        let Ok(parsed) = resp.json::<PollResponse>().await else {
            continue;
        };

        match parsed.status.as_str() {
            "approved" => {
                let cfg = RelayConfig {
                    relay_url: base.clone(),
                    device_id: parsed.device_id.ok_or("Missing deviceId from relay")?,
                    device_token: parsed
                        .device_token
                        .ok_or("Missing deviceToken from relay")?,
                    device_name: parsed.device_name.unwrap_or(name),
                };
                let saved_path = cfg.save(data_root)?;
                println!();
                println!("Connected! Saved credentials to {}", saved_path.display());
                println!("Remote URL: {}/d/{}/", cfg.relay_url, cfg.device_id);
                println!("Restart NekoHub (or run `nekohub serve`) to go online.");
                return Ok(cfg);
            }
            "expired" => {
                return Err("Pairing code expired. Please run `nekohub login` again.".into());
            }
            _ => {}
        }
    }

    Err("Timed out waiting for browser approval.".into())
}

fn open_browser_best_effort(url: &str) {
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("cmd")
            .args(["/C", "start", "", url])
            .spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("open").arg(url).spawn();
    }
    #[cfg(target_os = "linux")]
    {
        let _ = std::process::Command::new("xdg-open").arg(url).spawn();
    }
}

#[derive(Deserialize)]
#[serde(tag = "t")]
enum RelayInbound {
    #[serde(rename = "http_req")]
    HttpReq {
        id: String,
        method: String,
        path: String,
        #[serde(default)]
        headers: HashMap<String, String>,
        #[serde(default, rename = "bodyB64")]
        body_b64: String,
    },
    #[serde(rename = "ws_open")]
    WsOpen {
        cid: String,
        #[serde(default)]
        query: String,
    },
    #[serde(rename = "ws_msg")]
    WsMsg { cid: String, data: String },
    #[serde(rename = "ws_close")]
    WsClose { cid: String },
}

/// Spawns the resilient background outbound WebSocket bridge to `NekoHub` Cloud Relay.
/// Reconnects automatically with exponential backoff; zero impact when idle (DO Hibernation).
pub fn spawn_relay_loop(
    config: RelayConfig,
    router: Router,
    local_auth_token: String,
    local_ws_base: String,
) {
    tokio::spawn(async move {
        let mut backoff_secs: u64 = 1;
        loop {
            info!(
                device_id = %config.device_id,
                relay = %config.relay_url,
                "connecting outbound to NekoHub Cloud Relay"
            );
            match run_single_relay_session(&config, &router, &local_auth_token, &local_ws_base)
                .await
            {
                Ok(()) => {
                    warn!("cloud relay connection closed; reconnecting");
                    backoff_secs = 1;
                }
                Err(err) => {
                    warn!("cloud relay session error: {err}; retrying in {backoff_secs}s");
                }
            }
            tokio::time::sleep(Duration::from_secs(backoff_secs)).await;
            backoff_secs = (backoff_secs * 2).min(15);
        }
    });
}

async fn run_single_relay_session(
    config: &RelayConfig,
    router: &Router,
    local_auth_token: &str,
    local_ws_base: &str,
) -> Result<(), String> {
    let ws_url = config.agent_ws_url();
    let mut req = ws_url
        .into_client_request()
        .map_err(|e| format!("invalid relay ws url: {e}"))?;
    req.headers_mut().insert(
        "Authorization",
        HeaderValue::from_str(&format!("Bearer {}", config.device_token))
            .map_err(|e| format!("invalid device token header: {e}"))?,
    );
    req.headers_mut().insert(
        "X-Neko-Device-Id",
        HeaderValue::from_str(&config.device_id)
            .map_err(|e| format!("invalid device id header: {e}"))?,
    );

    let (ws_stream, _) = tokio_tungstenite::connect_async(req)
        .await
        .map_err(|e| format!("connect failed: {e}"))?;

    info!(device_id = %config.device_id, "NekoHub Cloud Relay connected (online)");

    let (mut ws_write, mut ws_read) = ws_stream.split();
    let (out_tx, mut out_rx) = mpsc::channel::<WsMsg>(256);

    // Writer task + periodic heartbeat ("ping" handled by DO auto-response at $0 wake cost)
    let writer_handle = tokio::spawn(async move {
        let mut heartbeat = tokio::time::interval(Duration::from_secs(30));
        loop {
            tokio::select! {
                maybe_msg = out_rx.recv() => {
                    match maybe_msg {
                        Some(msg) => {
                            if ws_write.send(msg).await.is_err() {
                                break;
                            }
                        }
                        None => break,
                    }
                }
                _ = heartbeat.tick() => {
                    if ws_write.send(WsMsg::Text("ping".into())).await.is_err() {
                        break;
                    }
                }
            }
        }
    });

    // Track multiplexed client WebSockets bridged to local 127.0.0.1:<port>/ws
    let client_bridges: Arc<Mutex<HashMap<String, mpsc::Sender<String>>>> =
        Arc::new(Mutex::new(HashMap::new()));

    // Detect half-open / zombie NAT sockets cleanly: writer sends "ping" every 30s and DO replies
    // "pong", so >75s without any inbound frame guarantees a dead connection.
    let read_liveness_timeout = Duration::from_secs(75);
    let mut exit_err: Option<String> = None;

    loop {
        let frame = match tokio::time::timeout(read_liveness_timeout, ws_read.next()).await {
            Ok(Some(f)) => f,
            Ok(None) => break,
            Err(_) => {
                exit_err = Some("relay heartbeat timeout (75s without pong)".to_string());
                break;
            }
        };
        let msg = match frame {
            Ok(m) => m,
            Err(e) => {
                exit_err = Some(format!("read error: {e}"));
                break;
            }
        };

        let text = match msg {
            WsMsg::Text(t) => t.to_string(),
            WsMsg::Binary(b) => String::from_utf8_lossy(&b).to_string(),
            WsMsg::Ping(p) => {
                let _ = out_tx.send(WsMsg::Pong(p)).await;
                continue;
            }
            WsMsg::Close(_) => break,
            _ => continue,
        };

        if text == "pong" || text == "ping" {
            continue;
        }

        let Ok(inbound) = serde_json::from_str::<RelayInbound>(&text) else {
            continue;
        };

        match inbound {
            RelayInbound::HttpReq {
                id,
                method,
                path,
                headers,
                body_b64,
            } => {
                let router_clone = router.clone();
                let auth_tok = local_auth_token.to_string();
                let tx_clone = out_tx.clone();
                tokio::spawn(async move {
                    let reply = execute_local_http(
                        router_clone,
                        &auth_tok,
                        &id,
                        &method,
                        &path,
                        headers,
                        &body_b64,
                    )
                    .await;
                    let _ = tx_clone.send(WsMsg::Text(reply.into())).await;
                });
            }
            RelayInbound::WsOpen { cid, query } => {
                let bridges = Arc::clone(&client_bridges);
                let tx_clone = out_tx.clone();
                let ws_target = if query.is_empty() {
                    format!("{local_ws_base}/ws?token={local_auth_token}")
                } else {
                    format!("{local_ws_base}/ws?token={local_auth_token}&{query}")
                };
                tokio::spawn(async move {
                    bridge_local_ws(cid, ws_target, bridges, tx_clone).await;
                });
            }
            RelayInbound::WsMsg { cid, data } => {
                let sender = { client_bridges.lock().await.get(&cid).cloned() };
                if let Some(s) = sender {
                    let _ = s.send(data).await;
                }
            }
            RelayInbound::WsClose { cid } => {
                client_bridges.lock().await.remove(&cid);
            }
        }
    }

    client_bridges.lock().await.clear();
    writer_handle.abort();
    match exit_err {
        Some(err) => Err(err),
        None => Ok(()),
    }
}

async fn execute_local_http(
    router: Router,
    local_auth_token: &str,
    req_id: &str,
    method_str: &str,
    path: &str,
    headers: HashMap<String, String>,
    body_b64: &str,
) -> String {
    let method = Method::from_bytes(method_str.as_bytes()).unwrap_or(Method::GET);
    let body_bytes = if body_b64.is_empty() {
        Vec::new()
    } else {
        B64.decode(body_b64).unwrap_or_default()
    };

    let mut builder = Request::builder().method(method).uri(path);
    for (k, v) in headers {
        if let (Ok(hn), Ok(hv)) = (
            HeaderName::from_bytes(k.as_bytes()),
            HeaderValue::from_str(&v),
        ) {
            builder = builder.header(hn, hv);
        }
    }
    // Authenticate internally with the local server's token (Relay already verified user ownership)
    if let Ok(hv) = HeaderValue::from_str(&format!("Bearer {local_auth_token}")) {
        builder = builder.header(axum::http::header::AUTHORIZATION, hv);
    }

    let Ok(req) = builder.body(Body::from(body_bytes)) else {
        return serde_json::json!({
            "t": "http_res",
            "id": req_id,
            "status": 400,
            "headers": { "content-type": "application/json" },
            "bodyB64": B64.encode(br#"{"error":"invalid_request"}"#),
        })
        .to_string();
    };

    match router.oneshot(req).await {
        Ok(resp) => {
            let status = resp.status().as_u16();
            let mut out_headers = HashMap::new();
            for (k, v) in resp.headers() {
                if let Ok(vs) = v.to_str() {
                    out_headers.insert(k.as_str().to_string(), vs.to_string());
                }
            }
            let bytes = to_bytes(resp.into_body(), MAX_RELAY_BODY_BYTES)
                .await
                .unwrap_or_default();
            serde_json::json!({
                "t": "http_res",
                "id": req_id,
                "status": status,
                "headers": out_headers,
                "bodyB64": B64.encode(&bytes),
            })
            .to_string()
        }
        Err(_) => serde_json::json!({
            "t": "http_res",
            "id": req_id,
            "status": 502,
            "headers": { "content-type": "application/json" },
            "bodyB64": B64.encode(br#"{"error":"local_router_error"}"#),
        })
        .to_string(),
    }
}

async fn bridge_local_ws(
    cid: String,
    local_ws_url: String,
    bridges: Arc<Mutex<HashMap<String, mpsc::Sender<String>>>>,
    relay_tx: mpsc::Sender<WsMsg>,
) {
    let Ok((local_ws, _)) = tokio_tungstenite::connect_async(&local_ws_url).await else {
        let _ = relay_tx
            .send(WsMsg::Text(
                serde_json::json!({ "t": "ws_close", "cid": cid })
                    .to_string()
                    .into(),
            ))
            .await;
        return;
    };

    let (mut l_write, mut l_read) = local_ws.split();
    let (to_local_tx, mut to_local_rx) = mpsc::channel::<String>(128);
    bridges.lock().await.insert(cid.clone(), to_local_tx);

    let forward_in = tokio::spawn(async move {
        while let Some(msg) = to_local_rx.recv().await {
            if l_write.send(WsMsg::Text(msg.into())).await.is_err() {
                break;
            }
        }
    });

    while let Some(Ok(frame)) = l_read.next().await {
        match frame {
            WsMsg::Text(t) => {
                let payload = serde_json::json!({
                    "t": "ws_msg",
                    "cid": cid,
                    "data": t.to_string(),
                })
                .to_string();
                if relay_tx.send(WsMsg::Text(payload.into())).await.is_err() {
                    break;
                }
            }
            WsMsg::Close(_) => break,
            _ => {}
        }
    }

    forward_in.abort();
    bridges.lock().await.remove(&cid);
    let _ = relay_tx
        .send(WsMsg::Text(
            serde_json::json!({ "t": "ws_close", "cid": cid })
                .to_string()
                .into(),
        ))
        .await;
}
