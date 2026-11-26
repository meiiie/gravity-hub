pub mod assets;
pub mod auth;

use std::collections::HashSet;
use std::sync::Arc;

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Path, Query, Request, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use chrono::Utc;
use futures_util::{SinkExt, StreamExt};
use gravity_core::{CoreError, HubRuntime};
use gravity_protocol::{
    ClientWsMessage, CreateSessionRequest, HubEvent, HubEventPayload, HubSettings,
    PromptImageAttachment,
};
use serde::Deserialize;
use serde_json::json;
use tower_http::compression::CompressionLayer;
use tower_http::trace::TraceLayer;
use tracing::{debug, warn};

pub use auth::{AuthConfig, SESSION_COOKIE_NAME};

#[derive(Clone)]
pub struct AppState {
    pub runtime: Arc<HubRuntime>,
    pub auth: AuthConfig,
}

#[derive(Debug, Deserialize)]
struct PairRequest {
    token: String,
}

#[derive(Debug, Deserialize)]
struct PinProjectRequest {
    path: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PromptBody {
    text: String,
    #[serde(default)]
    images: Vec<PromptImageAttachment>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ConfigBody {
    config_id: String,
    value: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ApprovalBody {
    #[serde(default)]
    option_id: Option<String>,
    #[serde(default)]
    cancelled: bool,
}

#[derive(Debug, Deserialize)]
struct WsQuery {
    token: Option<String>,
}

#[derive(Debug, Deserialize)]
struct WorkspaceFilesQuery {
    cwd: String,
    #[serde(default)]
    q: String,
}

#[derive(Debug, Deserialize)]
struct WorkspaceGitQuery {
    cwd: String,
}

async fn auth_middleware(State(state): State<AppState>, req: Request, next: Next) -> Response {
    if state.auth.authorize_headers(req.headers(), None) {
        next.run(req).await
    } else {
        (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": "unauthorized" })),
        )
            .into_response()
    }
}

pub fn build_router(state: AppState) -> Router {
    let protected_api = Router::new()
        .route("/api/auth/pair-info", get(auth_pair_info))
        .route("/api/health", get(api_health))
        .route(
            "/api/projects",
            get(api_list_projects).post(api_pin_project),
        )
        .route("/api/projects/{key}", delete(api_unpin_project))
        .route("/api/customizations", get(api_customizations))
        .route(
            "/api/settings",
            get(api_get_settings).put(api_update_settings),
        )
        .route("/api/workspace/files", get(api_workspace_files))
        .route("/api/workspace/git", get(api_workspace_git))
        .route("/api/sync", post(api_sync))
        .route("/api/sessions", post(api_create_session))
        .route("/api/sessions/{id}", get(api_get_session))
        .route(
            "/api/sessions/{id}/media/{filename}",
            get(api_get_session_media),
        )
        .route("/api/sessions/{id}/attach", post(api_attach_session))
        .route("/api/sessions/{id}/prompt", post(api_send_prompt))
        .route("/api/sessions/{id}/cancel", post(api_cancel_turn))
        .route("/api/sessions/{id}/config", post(api_set_config))
        .route("/api/approvals/{request_id}", post(api_respond_approval))
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            auth_middleware,
        ));

    Router::new()
        .route("/healthz", get(healthz))
        .route("/api/auth/pair", post(auth_pair))
        .route("/api/auth/status", get(auth_status))
        .merge(protected_api)
        .route("/ws", get(ws_handler))
        .fallback(assets::serve_static)
        .layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

fn require_auth(
    state: &AppState,
    headers: &HeaderMap,
    query_token: Option<&str>,
) -> Option<Response> {
    if state.auth.authorize_headers(headers, query_token) {
        None
    } else {
        Some(
            (
                StatusCode::UNAUTHORIZED,
                Json(json!({ "error": "unauthorized" })),
            )
                .into_response(),
        )
    }
}

fn map_core_error(err: &CoreError) -> Response {
    let status = match err {
        CoreError::SessionNotFound(_) => StatusCode::NOT_FOUND,
        CoreError::InvalidPath(_) => StatusCode::BAD_REQUEST,
        CoreError::AdapterUnavailable(_) => StatusCode::SERVICE_UNAVAILABLE,
        CoreError::Adapter(_) | CoreError::Database(_) => StatusCode::INTERNAL_SERVER_ERROR,
    };
    (status, Json(json!({ "error": err.to_string() }))).into_response()
}

async fn healthz() -> impl IntoResponse {
    Json(json!({
        "status": "ok",
        "version": env!("CARGO_PKG_VERSION")
    }))
}

async fn auth_status(State(state): State<AppState>, headers: HeaderMap) -> impl IntoResponse {
    let authenticated = state.auth.authorize_headers(&headers, None);
    Json(json!({ "authenticated": authenticated }))
}

async fn auth_pair_info(State(state): State<AppState>, headers: HeaderMap) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    Json(json!({ "token": state.auth.token() })).into_response()
}

async fn auth_pair(State(state): State<AppState>, Json(body): Json<PairRequest>) -> Response {
    if !state.auth.verify(body.token.trim()) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": "invalid pairing token" })),
        )
            .into_response();
    }

    let cookie = format!(
        "{SESSION_COOKIE_NAME}={}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000",
        state.auth.token()
    );
    let mut resp = (StatusCode::OK, Json(json!({ "ok": true }))).into_response();
    if let Ok(val) = HeaderValue::from_str(&cookie) {
        resp.headers_mut().insert(header::SET_COOKIE, val);
    }
    resp
}

async fn api_health(State(state): State<AppState>, headers: HeaderMap) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    Json(state.runtime.health().await).into_response()
}

async fn api_list_projects(State(state): State<AppState>, headers: HeaderMap) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    let projects = state.runtime.list_projects().await;
    Json(json!({ "projects": projects })).into_response()
}

async fn api_pin_project(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<PinProjectRequest>,
) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    match state.runtime.pin_project(&body.path).await {
        Ok(project) => (StatusCode::CREATED, Json(json!({ "project": project }))).into_response(),
        Err(err) => map_core_error(&err),
    }
}

async fn api_unpin_project(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(key): Path<String>,
) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    match state.runtime.unpin_project(&key).await {
        Ok(()) => Json(json!({ "ok": true })).into_response(),
        Err(err) => map_core_error(&err),
    }
}

async fn api_customizations(State(state): State<AppState>, headers: HeaderMap) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    Json(state.runtime.customizations().await).into_response()
}

async fn api_get_settings(State(state): State<AppState>, headers: HeaderMap) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    Json(state.runtime.get_settings().await).into_response()
}

async fn api_update_settings(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<HubSettings>,
) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    match state.runtime.update_settings(body).await {
        Ok(saved) => Json(saved).into_response(),
        Err(err) => map_core_error(&err),
    }
}

async fn api_workspace_files(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<WorkspaceFilesQuery>,
) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    match state.runtime.workspace_files(&query.cwd, &query.q).await {
        Ok(files) => Json(json!({ "files": files })).into_response(),
        Err(err) => map_core_error(&err),
    }
}

async fn api_workspace_git(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<WorkspaceGitQuery>,
) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    match state.runtime.workspace_git(&query.cwd).await {
        Ok(info) => Json(info).into_response(),
        Err(err) => map_core_error(&err),
    }
}

async fn api_sync(State(state): State<AppState>, headers: HeaderMap) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    let _ = state.runtime.refresh_sessions_from_vault().await;
    state.runtime.sync_sessions_from_adapter().await;
    let projects = state.runtime.list_projects().await;
    Json(json!({ "projects": projects })).into_response()
}

async fn api_create_session(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<CreateSessionRequest>,
) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    match state.runtime.create_session(body).await {
        Ok(session) => (StatusCode::CREATED, Json(json!({ "session": session }))).into_response(),
        Err(err) => map_core_error(&err),
    }
}

async fn api_get_session(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    if id.contains("..") || id.contains(['/', '\\']) {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "invalid session id" })),
        )
            .into_response();
    }
    match state.runtime.get_session_detail(&id).await {
        Ok(detail) => {
            let etag = compute_session_etag(&detail);
            if headers
                .get(header::IF_NONE_MATCH)
                .and_then(|v| v.to_str().ok())
                .is_some_and(|inm| inm.trim() == etag)
            {
                return (
                    StatusCode::NOT_MODIFIED,
                    [
                        (header::ETAG, etag),
                        (header::CACHE_CONTROL, "private, no-cache".to_string()),
                    ],
                )
                    .into_response();
            }
            let mut resp = Json(detail).into_response();
            if let Ok(val) = HeaderValue::from_str(&etag) {
                resp.headers_mut().insert(header::ETAG, val);
            }
            resp.headers_mut().insert(
                header::CACHE_CONTROL,
                HeaderValue::from_static("private, no-cache"),
            );
            resp
        }
        Err(err) => map_core_error(&err),
    }
}

fn compute_session_etag(detail: &gravity_protocol::SessionDetail) -> String {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    let mut mix = |bytes: &[u8]| {
        for &b in bytes {
            h ^= u64::from(b);
            h = h.wrapping_mul(0x0100_0000_01b3);
        }
        h ^= 0xff;
        h = h.wrapping_mul(0x0100_0000_01b3);
    };
    mix(detail.summary.id.as_bytes());
    mix(detail.summary.title.as_bytes());
    mix(detail.summary.updated_at.as_bytes());
    mix(&[match detail.summary.status {
        gravity_protocol::RunStatus::Idle => 0,
        gravity_protocol::RunStatus::Running => 1,
        gravity_protocol::RunStatus::NeedsApproval => 2,
        gravity_protocol::RunStatus::Cancelling => 3,
        gravity_protocol::RunStatus::Error => 4,
    }]);
    mix(&[u8::from(detail.summary.has_background_tasks)]);
    mix(&(detail.items.len() as u64).to_le_bytes());
    if let Some(last) = detail.items.last() {
        mix(&last.step_index.to_le_bytes());
        mix(last.id.as_bytes());
    }
    mix(&detail.summary.context_used.unwrap_or(0).to_le_bytes());
    mix(&(detail.config_options.len() as u64).to_le_bytes());
    for opt in &detail.config_options {
        mix(opt.id.as_bytes());
        mix(opt.current_value.as_bytes());
    }
    mix(&(detail.pending_approvals.len() as u64).to_le_bytes());
    for ap in &detail.pending_approvals {
        mix(ap.request_id.as_bytes());
    }
    format!("W/\"{h:016x}\"")
}

async fn api_get_session_media(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((id, filename)): Path<(String, String)>,
) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    let Some(path) = state.runtime.resolve_session_media(&id, &filename) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let Ok(bytes) = tokio::fs::read(&path).await else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let mime = sniff_image_mime(&filename, &bytes);
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, HeaderValue::from_static(mime)),
            (
                header::CACHE_CONTROL,
                HeaderValue::from_static("private, max-age=3600"),
            ),
            (
                header::X_CONTENT_TYPE_OPTIONS,
                HeaderValue::from_static("nosniff"),
            ),
        ],
        bytes,
    )
        .into_response()
}

fn sniff_image_mime(filename: &str, bytes: &[u8]) -> &'static str {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return "image/png";
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return "image/jpeg";
    }
    if bytes.starts_with(b"GIF8") {
        return "image/gif";
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return "image/webp";
    }
    let ext = std::path::Path::new(filename)
        .extension()
        .and_then(|e| e.to_str());
    match ext {
        Some(e) if e.eq_ignore_ascii_case("png") => "image/png",
        Some(e) if e.eq_ignore_ascii_case("jpg") || e.eq_ignore_ascii_case("jpeg") => "image/jpeg",
        Some(e) if e.eq_ignore_ascii_case("webp") => "image/webp",
        Some(e) if e.eq_ignore_ascii_case("gif") => "image/gif",
        _ => "application/octet-stream",
    }
}

async fn api_attach_session(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    match state.runtime.ensure_attached(&id).await {
        Ok(options) => Json(json!({ "configOptions": options })).into_response(),
        Err(err) => map_core_error(&err),
    }
}

async fn api_send_prompt(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<PromptBody>,
) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    match state.runtime.send_prompt(&id, body.text, body.images).await {
        Ok(()) => (StatusCode::ACCEPTED, Json(json!({ "ok": true }))).into_response(),
        Err(err) => map_core_error(&err),
    }
}

async fn api_cancel_turn(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    match state.runtime.cancel_turn(&id).await {
        Ok(()) => Json(json!({ "ok": true })).into_response(),
        Err(err) => map_core_error(&err),
    }
}

async fn api_set_config(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<ConfigBody>,
) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    match state
        .runtime
        .set_config_option(&id, &body.config_id, &body.value)
        .await
    {
        Ok(options) => Json(json!({ "configOptions": options })).into_response(),
        Err(err) => map_core_error(&err),
    }
}

async fn api_respond_approval(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(request_id): Path<String>,
    Json(body): Json<ApprovalBody>,
) -> Response {
    if let Some(r) = require_auth(&state, &headers, None) {
        return r;
    }
    match state
        .runtime
        .respond_approval(&request_id, body.option_id.as_deref(), body.cancelled)
        .await
    {
        Ok(()) => Json(json!({ "ok": true })).into_response(),
        Err(err) => map_core_error(&err),
    }
}

async fn ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<WsQuery>,
) -> Response {
    if let Some(r) = require_auth(&state, &headers, query.token.as_deref()) {
        return r;
    }
    ws.on_upgrade(move |socket| handle_ws_socket(socket, state))
}

async fn handle_ws_socket(socket: WebSocket, state: AppState) {
    let (mut sink, mut stream) = socket.split();
    let mut rx = state.runtime.subscribe_events();
    let (direct_tx, mut direct_rx) = tokio::sync::mpsc::channel::<Arc<str>>(256);
    let subscribed = Arc::new(tokio::sync::RwLock::new(HashSet::<String>::new()));

    // Writer task forwards pre-serialized `Arc<str>` frames directly (zero per-subscriber
    // JSON serialization) for both broadcast events and direct replay/pong responses.
    let sub_reader = Arc::clone(&subscribed);
    let writer = tokio::spawn(async move {
        loop {
            tokio::select! {
                Some(json_frame) = direct_rx.recv() => {
                    if sink.send(Message::Text(json_frame.as_ref().into())).await.is_err() {
                        break;
                    }
                }
                res = rx.recv() => {
                    match res {
                        Ok(ev) => {
                            let deliver = match &ev.session_id {
                                None => true,
                                Some(sid) => {
                                    let guard = sub_reader.read().await;
                                    guard.is_empty() || guard.contains(sid.as_ref())
                                }
                            };
                            if deliver
                                && sink.send(Message::Text(ev.json.as_ref().into())).await.is_err()
                            {
                                break;
                            }
                        }
                        Err(tokio::sync::broadcast::error::RecvError::Lagged(skipped)) => {
                            warn!("ws client lagged by {skipped} events");
                        }
                        Err(tokio::sync::broadcast::error::RecvError::Closed) => break,
                    }
                }
            }
        }
    });

    while let Some(Ok(msg)) = stream.next().await {
        let Message::Text(text) = msg else {
            if matches!(msg, Message::Close(_)) {
                break;
            }
            continue;
        };
        let Ok(cmd) = serde_json::from_str::<ClientWsMessage>(&text) else {
            debug!("ignoring malformed WS message");
            continue;
        };
        match cmd {
            ClientWsMessage::Subscribe {
                session_id,
                after_seq,
            } => {
                let inserted = subscribed.write().await.insert(session_id.clone());
                if inserted {
                    state.runtime.register_subscriber(&session_id).await;
                }
                if after_seq > 0 {
                    let missed = state.runtime.replay_events(&session_id, after_seq).await;
                    for ev in missed {
                        if direct_tx.send(ev.json).await.is_err() {
                            break;
                        }
                    }
                }
            }
            ClientWsMessage::Unsubscribe { session_id } => {
                if subscribed.write().await.remove(&session_id) {
                    state.runtime.unregister_subscriber(&session_id).await;
                }
            }
            ClientWsMessage::SendPrompt {
                session_id,
                text,
                images,
            } => {
                if let Err(err) = state.runtime.send_prompt(&session_id, text, images).await
                    && let Ok(frame) = serde_json::to_string(&HubEvent {
                        seq: 0,
                        session_id: Some(session_id),
                        timestamp: Utc::now().to_rfc3339(),
                        payload: HubEventPayload::Error {
                            message: err.to_string(),
                        },
                    })
                {
                    let _ = direct_tx.send(Arc::<str>::from(frame)).await;
                }
            }
            ClientWsMessage::CancelTurn { session_id } => {
                let _ = state.runtime.cancel_turn(&session_id).await;
            }
            ClientWsMessage::SetConfigOption {
                session_id,
                config_id,
                value,
            } => {
                if let Err(err) = state
                    .runtime
                    .set_config_option(&session_id, &config_id, &value)
                    .await
                    && let Ok(frame) = serde_json::to_string(&HubEvent {
                        seq: 0,
                        session_id: Some(session_id),
                        timestamp: Utc::now().to_rfc3339(),
                        payload: HubEventPayload::Error {
                            message: err.to_string(),
                        },
                    })
                {
                    let _ = direct_tx.send(Arc::<str>::from(frame)).await;
                }
            }
            ClientWsMessage::RespondApproval {
                request_id,
                option_id,
                cancelled,
            } => {
                let _ = state
                    .runtime
                    .respond_approval(&request_id, option_id.as_deref(), cancelled)
                    .await;
            }
            ClientWsMessage::Ping => {
                if let Ok(frame) = serde_json::to_string(&HubEvent {
                    seq: 0,
                    session_id: None,
                    timestamp: Utc::now().to_rfc3339(),
                    payload: HubEventPayload::Pong {
                        server_time: Utc::now().to_rfc3339(),
                    },
                }) {
                    let _ = direct_tx.send(Arc::<str>::from(frame)).await;
                }
            }
        }
    }

    let remaining: Vec<String> = subscribed.write().await.drain().collect();
    for sid in remaining {
        state.runtime.unregister_subscriber(&sid).await;
    }
    writer.abort();
}
