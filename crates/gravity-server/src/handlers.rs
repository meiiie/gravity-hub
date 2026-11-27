use std::io::Write as _;
use std::sync::Arc;

use axum::extract::{Extension, Path, Query, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::Json;
use flate2::{Compression, write::GzEncoder};
use gravity_core::{CoreError, SessionDetailFetch};
use gravity_protocol::{CreateSessionRequest, HubSettings, PromptImageAttachment};
use serde::Deserialize;
use serde_json::json;
use tokio::sync::RwLock;

use crate::{AppState, SESSION_COOKIE_NAME};

const MAX_SERIALIZED_CACHE_ENTRIES: usize = 6;
const GZIP_CACHE_MIN_BYTES: usize = 1024;

#[derive(Clone)]
struct CachedJsonEntry {
    session_id: String,
    etag: String,
    raw: axum::body::Bytes,
    gzip: Option<axum::body::Bytes>,
}

/// Bounded 6-slot HTTP transport cache storing pre-serialized AND pre-compressed gzip JSON
/// `Bytes` keyed by `(session_id, etag)` so reloads and multi-device opens skip both
/// `serde_json::to_vec` AND per-request gzip re-compression completely.
#[derive(Clone, Default)]
pub(crate) struct SessionJsonCache {
    entries: Arc<RwLock<Vec<CachedJsonEntry>>>,
}

impl SessionJsonCache {
    async fn get(&self, session_id: &str, etag: &str) -> Option<CachedJsonEntry> {
        let guard = self.entries.read().await;
        guard
            .iter()
            .find(|e| e.session_id == session_id && e.etag == etag)
            .cloned()
    }

    async fn insert(&self, entry: CachedJsonEntry) {
        let mut guard = self.entries.write().await;
        guard.retain(|e| e.session_id != entry.session_id);
        if guard.len() >= MAX_SERIALIZED_CACHE_ENTRIES {
            guard.remove(0);
        }
        guard.push(entry);
    }
}

fn accepts_gzip(headers: &HeaderMap) -> bool {
    headers
        .get(header::ACCEPT_ENCODING)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|enc| {
            enc.split(',')
                .any(|part| part.trim().to_ascii_lowercase().starts_with("gzip"))
        })
}

fn compress_gzip_fast(raw: &[u8]) -> Option<axum::body::Bytes> {
    if raw.len() < GZIP_CACHE_MIN_BYTES {
        return None;
    }
    let mut encoder = GzEncoder::new(Vec::with_capacity(raw.len() / 4), Compression::fast());
    encoder.write_all(raw).ok()?;
    let gz = encoder.finish().ok()?;
    (gz.len() < raw.len()).then(|| axum::body::Bytes::from(gz))
}

#[derive(Debug, Deserialize)]
pub(crate) struct PairRequest {
    token: String,
}

#[derive(Debug, Deserialize)]
pub(crate) struct PinProjectRequest {
    path: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PromptBody {
    text: String,
    #[serde(default)]
    images: Vec<PromptImageAttachment>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ConfigBody {
    config_id: String,
    value: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ApprovalBody {
    #[serde(default)]
    option_id: Option<String>,
    #[serde(default)]
    cancelled: bool,
}

#[derive(Debug, Deserialize)]
pub(crate) struct WorkspaceFilesQuery {
    cwd: String,
    #[serde(default)]
    q: String,
}

#[derive(Debug, Deserialize)]
pub(crate) struct WorkspaceGitQuery {
    cwd: String,
}

#[derive(Debug, Deserialize)]
pub(crate) struct UsageQuery {
    #[serde(default)]
    refresh: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CreateSavedPromptBody {
    #[serde(default)]
    title: Option<String>,
    content: String,
    #[serde(default)]
    pinned: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct UpdateSavedPromptBody {
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    content: Option<String>,
    #[serde(default)]
    pinned: Option<bool>,
}

pub(crate) fn map_core_error(err: &CoreError) -> Response {
    let status = match err {
        CoreError::SessionNotFound(_) => StatusCode::NOT_FOUND,
        CoreError::InvalidPath(_) => StatusCode::BAD_REQUEST,
        CoreError::AdapterUnavailable(_) => StatusCode::SERVICE_UNAVAILABLE,
        CoreError::Adapter(_) | CoreError::Database(_) => StatusCode::INTERNAL_SERVER_ERROR,
    };
    (status, Json(json!({ "error": err.to_string() }))).into_response()
}

pub(crate) async fn healthz() -> impl IntoResponse {
    Json(json!({
        "status": "ok",
        "version": env!("CARGO_PKG_VERSION")
    }))
}

pub(crate) async fn auth_status(State(state): State<AppState>, headers: HeaderMap) -> impl IntoResponse {
    let authenticated = state.auth.authorize_headers(&headers, None);
    Json(json!({ "authenticated": authenticated }))
}

pub(crate) async fn auth_pair(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<PairRequest>,
) -> Response {
    if !state.auth.verify(body.token.trim()) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": "invalid pairing token" })),
        )
            .into_response();
    }

    let is_https = headers
        .get("x-forwarded-proto")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.eq_ignore_ascii_case("https"));
    let secure_attr = if is_https { "; Secure" } else { "" };

    let cookie = format!(
        "{SESSION_COOKIE_NAME}={}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000{secure_attr}",
        state.auth.token()
    );
    let mut resp = (StatusCode::OK, Json(json!({ "ok": true }))).into_response();
    if let Ok(val) = HeaderValue::from_str(&cookie) {
        resp.headers_mut().insert(header::SET_COOKIE, val);
    }
    resp
}

// All handlers below sit behind `auth_middleware` on `protected_api`.

pub(crate) async fn auth_pair_info(State(state): State<AppState>) -> impl IntoResponse {
    Json(json!({
        "token": state.auth.token(),
        "bindAddr": state.network.bind_addr.to_string(),
        "lanOrigin": state.network.lan_origin,
        "publicOrigin": state.network.public_origin,
        "isLoopbackOnly": state.network.is_loopback_only,
    }))
}

pub(crate) async fn api_health(State(state): State<AppState>) -> impl IntoResponse {
    Json(state.runtime.health().await)
}

pub(crate) async fn api_list_projects(State(state): State<AppState>) -> impl IntoResponse {
    let projects = state.runtime.list_projects().await;
    Json(json!({ "projects": projects }))
}

pub(crate) async fn api_pin_project(
    State(state): State<AppState>,
    Json(body): Json<PinProjectRequest>,
) -> Response {
    match state.runtime.pin_project(&body.path).await {
        Ok(project) => (StatusCode::CREATED, Json(json!({ "project": project }))).into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_unpin_project(
    State(state): State<AppState>,
    Path(key): Path<String>,
) -> Response {
    match state.runtime.unpin_project(&key).await {
        Ok(()) => Json(json!({ "ok": true })).into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_customizations(State(state): State<AppState>) -> impl IntoResponse {
    Json(state.runtime.customizations().await)
}

pub(crate) async fn api_usage(
    State(state): State<AppState>,
    Query(query): Query<UsageQuery>,
) -> impl IntoResponse {
    Json(state.runtime.usage_summary(query.refresh).await)
}

pub(crate) async fn api_get_settings(State(state): State<AppState>) -> impl IntoResponse {
    Json(state.runtime.get_settings().await)
}

pub(crate) async fn api_update_settings(
    State(state): State<AppState>,
    Json(body): Json<HubSettings>,
) -> Response {
    match state.runtime.update_settings(body).await {
        Ok(saved) => Json(saved).into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_list_prompts(State(state): State<AppState>) -> Response {
    match state.runtime.list_saved_prompts().await {
        Ok(prompts) => Json(json!({ "prompts": prompts })).into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_create_prompt(
    State(state): State<AppState>,
    Json(body): Json<CreateSavedPromptBody>,
) -> Response {
    if body.content.trim().is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "prompt content cannot be empty" })),
        )
            .into_response();
    }
    if body.content.len() > 65_536 {
        return (
            StatusCode::PAYLOAD_TOO_LARGE,
            Json(json!({ "error": "prompt content too large" })),
        )
            .into_response();
    }
    match state
        .runtime
        .create_saved_prompt(body.title, body.content, body.pinned)
        .await
    {
        Ok(prompt) => (StatusCode::CREATED, Json(json!({ "prompt": prompt }))).into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_update_prompt(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<UpdateSavedPromptBody>,
) -> Response {
    if body.content.as_ref().is_some_and(|c| c.len() > 65_536) {
        return (
            StatusCode::PAYLOAD_TOO_LARGE,
            Json(json!({ "error": "prompt content too large" })),
        )
            .into_response();
    }
    match state
        .runtime
        .update_saved_prompt(&id, body.title, body.content, body.pinned)
        .await
    {
        Ok(Some(prompt)) => Json(json!({ "prompt": prompt })).into_response(),
        Ok(None) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "prompt not found" })),
        )
            .into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_use_prompt(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Response {
    match state.runtime.use_saved_prompt(&id).await {
        Ok(Some(prompt)) => Json(json!({ "prompt": prompt })).into_response(),
        Ok(None) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "prompt not found" })),
        )
            .into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_delete_prompt(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Response {
    match state.runtime.delete_saved_prompt(&id).await {
        Ok(true) => Json(json!({ "ok": true })).into_response(),
        Ok(false) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "prompt not found" })),
        )
            .into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_workspace_files(
    State(state): State<AppState>,
    Query(query): Query<WorkspaceFilesQuery>,
) -> Response {
    match state.runtime.workspace_files(&query.cwd, &query.q).await {
        Ok(files) => Json(json!({ "files": files })).into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_workspace_git(
    State(state): State<AppState>,
    Query(query): Query<WorkspaceGitQuery>,
) -> Response {
    match state.runtime.workspace_git(&query.cwd).await {
        Ok(info) => Json(info).into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_sync(State(state): State<AppState>) -> impl IntoResponse {
    let _ = state.runtime.refresh_sessions_from_vault().await;
    state.runtime.sync_sessions_from_adapter().await;
    state.runtime.sync_account_catalog_from_adapter().await;
    let projects = state.runtime.list_projects().await;
    Json(json!({ "projects": projects }))
}

pub(crate) async fn api_create_session(
    State(state): State<AppState>,
    Json(body): Json<CreateSessionRequest>,
) -> Response {
    match state.runtime.create_session(body).await {
        Ok(session) => (StatusCode::CREATED, Json(json!({ "session": session }))).into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_get_session(
    State(state): State<AppState>,
    Extension(json_cache): Extension<SessionJsonCache>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Response {
    if id.contains("..") || id.contains(['/', '\\']) {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "invalid session id" })),
        )
            .into_response();
    }
    let if_none_match = headers
        .get(header::IF_NONE_MATCH)
        .and_then(|v| v.to_str().ok());

    // Fast path: check live ETag under shared read locks before cloning or serializing.
    let live_etag = match state.runtime.peek_session_etag(&id).await {
        Ok(tag) => tag,
        Err(err) => return map_core_error(&err),
    };
    if if_none_match.is_some_and(|inm| inm.trim() == live_etag) {
        return (
            StatusCode::NOT_MODIFIED,
            [
                (header::ETAG, live_etag),
                (header::CACHE_CONTROL, "private, no-cache".to_string()),
            ],
        )
            .into_response();
    }
    let wants_gzip = accepts_gzip(&headers);
    if let Some(cached) = json_cache.get(&id, &live_etag).await {
        return cached_json_response(&cached, wants_gzip);
    }

    match state
        .runtime
        .get_session_detail_conditional(&id, if_none_match)
        .await
    {
        Ok(SessionDetailFetch::NotModified { etag }) => (
            StatusCode::NOT_MODIFIED,
            [
                (header::ETAG, etag),
                (header::CACHE_CONTROL, "private, no-cache".to_string()),
            ],
        )
            .into_response(),
        Ok(SessionDetailFetch::Modified { detail, etag }) => {
            let Ok(vec_bytes) = serde_json::to_vec(&*detail) else {
                return StatusCode::INTERNAL_SERVER_ERROR.into_response();
            };
            let raw = axum::body::Bytes::from(vec_bytes);
            let gzip = if raw.len() >= 64 * 1024 {
                let raw_clone = raw.clone();
                tokio::task::spawn_blocking(move || compress_gzip_fast(&raw_clone))
                    .await
                    .ok()
                    .flatten()
            } else {
                compress_gzip_fast(&raw)
            };
            let entry = CachedJsonEntry {
                session_id: id,
                etag,
                raw,
                gzip,
            };
            let resp = cached_json_response(&entry, wants_gzip);
            json_cache.insert(entry).await;
            resp
        }
        Err(err) => map_core_error(&err),
    }
}

fn cached_json_response(entry: &CachedJsonEntry, wants_gzip: bool) -> Response {
    let (body, is_gzip) = match (wants_gzip, &entry.gzip) {
        (true, Some(gz)) => (gz.clone(), true),
        _ => (entry.raw.clone(), false),
    };
    let mut resp = (
        StatusCode::OK,
        [
            (
                header::CONTENT_TYPE,
                HeaderValue::from_static("application/json"),
            ),
            (
                header::CACHE_CONTROL,
                HeaderValue::from_static("private, no-cache"),
            ),
            (header::VARY, HeaderValue::from_static("accept-encoding")),
        ],
        body,
    )
        .into_response();
    if is_gzip {
        resp.headers_mut()
            .insert(header::CONTENT_ENCODING, HeaderValue::from_static("gzip"));
    }
    if let Ok(val) = HeaderValue::from_str(&entry.etag) {
        resp.headers_mut().insert(header::ETAG, val);
    }
    resp
}

pub(crate) async fn api_get_session_media(
    State(state): State<AppState>,
    Path((id, filename)): Path<(String, String)>,
) -> Response {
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

pub(crate) async fn api_attach_session(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Response {
    match state.runtime.ensure_attached(&id).await {
        Ok(options) => Json(json!({ "configOptions": options })).into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_send_prompt(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<PromptBody>,
) -> Response {
    match state.runtime.send_prompt(&id, body.text, body.images).await {
        Ok(()) => (StatusCode::ACCEPTED, Json(json!({ "ok": true }))).into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_cancel_turn(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Response {
    match state.runtime.cancel_turn(&id).await {
        Ok(()) => Json(json!({ "ok": true })).into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_set_config(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<ConfigBody>,
) -> Response {
    match state
        .runtime
        .set_config_option(&id, &body.config_id, &body.value)
        .await
    {
        Ok(options) => Json(json!({ "configOptions": options })).into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_respond_approval(
    State(state): State<AppState>,
    Path(request_id): Path<String>,
    Json(body): Json<ApprovalBody>,
) -> Response {
    match state
        .runtime
        .respond_approval(&request_id, body.option_id.as_deref(), body.cancelled)
        .await
    {
        Ok(()) => Json(json!({ "ok": true })).into_response(),
        Err(err) => map_core_error(&err),
    }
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

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::read::GzDecoder;
    use std::io::Read as _;

    #[test]
    fn detects_gzip_in_accept_encoding_header() {
        let mut h = HeaderMap::new();
        assert!(!accepts_gzip(&h));
        h.insert(header::ACCEPT_ENCODING, HeaderValue::from_static("br, gzip, deflate"));
        assert!(accepts_gzip(&h));
        h.insert(header::ACCEPT_ENCODING, HeaderValue::from_static("identity"));
        assert!(!accepts_gzip(&h));
    }

    #[test]
    fn precompresses_large_json_payloads_losslessly() {
        let payload = "{\"items\":[".to_string() + &"{\"text\":\"hello world\"},".repeat(120) + "]}";
        let gz = compress_gzip_fast(payload.as_bytes()).expect("expected gzip output");
        assert!(gz.len() < payload.len());
        let mut dec = GzDecoder::new(&gz[..]);
        let mut restored = String::new();
        dec.read_to_string(&mut restored).unwrap();
        assert_eq!(restored, payload);
    }
}
