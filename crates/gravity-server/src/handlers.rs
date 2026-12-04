use std::io::Write as _;
use std::path::{Component, Path as StdPath, PathBuf};
use std::sync::Arc;

use axum::Json;
use axum::body::Body;
use axum::extract::{Extension, Path, Query, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use flate2::{Compression, write::GzEncoder};
use futures_util::stream;
use gravity_core::{CoreError, SessionDetailFetch};
use gravity_protocol::{CreateSessionRequest, HubSettings, PromptImageAttachment};
use serde::Deserialize;
use serde_json::json;
use tokio::io::{AsyncReadExt, AsyncSeekExt};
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
#[serde(rename_all = "camelCase")]
pub(crate) struct WorkspaceExecBody {
    cwd: String,
    command: String,
    #[serde(default)]
    timeout_secs: Option<u64>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct LocalFileQuery {
    path: String,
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

pub(crate) async fn auth_status(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> impl IntoResponse {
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

const MAX_EXEC_OUTPUT_BYTES: usize = 128 * 1024;

fn truncate_utf8_bytes(bytes: &[u8], limit: usize) -> (String, bool) {
    if bytes.len() <= limit {
        return (String::from_utf8_lossy(bytes).into_owned(), false);
    }
    let slice = &bytes[..limit];
    (
        format!(
            "{}\n… [truncated at {} KB]",
            String::from_utf8_lossy(slice),
            limit / 1024
        ),
        true,
    )
}

pub(crate) async fn api_workspace_exec(
    State(state): State<AppState>,
    Json(body): Json<WorkspaceExecBody>,
) -> Response {
    let command = body.command.trim();
    if command.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Lệnh terminal không được để trống." })),
        )
            .into_response();
    }
    let dir = match state.runtime.resolve_dir_for_exec(&body.cwd) {
        Ok(d) => d,
        Err(err) => return map_core_error(&err),
    };
    let timeout_secs = body.timeout_secs.unwrap_or(20).clamp(1, 60);
    let started = std::time::Instant::now();

    #[cfg(windows)]
    let mut cmd = {
        let mut c = tokio::process::Command::new("powershell.exe");
        c.args(["-NoProfile", "-NonInteractive", "-Command", command]);
        c
    };
    #[cfg(not(windows))]
    let mut cmd = {
        let mut c = tokio::process::Command::new("sh");
        c.args(["-c", command]);
        c
    };

    cmd.current_dir(&dir)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .kill_on_drop(true);

    let result =
        tokio::time::timeout(std::time::Duration::from_secs(timeout_secs), cmd.output()).await;

    let duration_ms = started.elapsed().as_millis() as u64;
    match result {
        Ok(Ok(output)) => {
            let (stdout, stdout_truncated) =
                truncate_utf8_bytes(&output.stdout, MAX_EXEC_OUTPUT_BYTES);
            let (stderr, stderr_truncated) =
                truncate_utf8_bytes(&output.stderr, MAX_EXEC_OUTPUT_BYTES);
            let exit_code = output.status.code().unwrap_or(-1);
            Json(json!({
                "ok": output.status.success(),
                "exitCode": exit_code,
                "stdout": stdout,
                "stderr": stderr,
                "truncated": stdout_truncated || stderr_truncated,
                "timedOut": false,
                "durationMs": duration_ms,
                "cwd": dir.to_string_lossy(),
            }))
            .into_response()
        }
        Ok(Err(err)) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": format!("Không thể chạy lệnh: {err}") })),
        )
            .into_response(),
        Err(_) => Json(json!({
            "ok": false,
            "exitCode": -1,
            "stdout": "",
            "stderr": format!("Lệnh vượt quá giới hạn thời gian ({timeout_secs}s) và đã tự dừng."),
            "truncated": false,
            "timedOut": true,
            "durationMs": duration_ms,
            "cwd": dir.to_string_lossy(),
        }))
        .into_response(),
    }
}

const MAX_PREVIEW_TEXT_BYTES: usize = 512 * 1024;
const RAW_STREAM_CHUNK_BYTES: usize = 64 * 1024;

fn percent_decode_utf8(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let h1 = (bytes[i + 1] as char).to_digit(16);
            let h2 = (bytes[i + 2] as char).to_digit(16);
            if let (Some(a), Some(b)) = (h1, h2) {
                out.push(((a << 4) | b) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn percent_encode_query_value(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 16);
    for &b in input.as_bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~' | b'/' | b':') {
            out.push(b as char);
        } else {
            use std::fmt::Write as _;
            let _ = write!(out, "%{b:02X}");
        }
    }
    out
}

/// Parses a `file:///` URI or raw local path plus optional `#L10-L20` line fragment.
pub(crate) fn parse_local_file_reference(raw: &str) -> (PathBuf, Option<u32>, Option<u32>) {
    let trimmed = raw.trim();
    let (without_frag, frag) = match trimmed.split_once('#') {
        Some((before, after)) => (before, Some(after)),
        None => (trimmed, None),
    };
    let (start_line, end_line) = frag.map_or((None, None), parse_line_fragment);

    let without_scheme = if let Some(rest) = without_frag.strip_prefix("file:///") {
        // Windows `file:///C:/foo` -> `C:/foo`; POSIX `file:///Users/foo` -> `/Users/foo`
        let decoded = percent_decode_utf8(rest);
        let bytes = decoded.as_bytes();
        if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
            decoded
        } else {
            format!("/{decoded}")
        }
    } else if let Some(rest) = without_frag.strip_prefix("file://") {
        percent_decode_utf8(rest)
    } else {
        percent_decode_utf8(without_frag)
    };

    (PathBuf::from(without_scheme), start_line, end_line)
}

fn parse_line_fragment(frag: &str) -> (Option<u32>, Option<u32>) {
    let s = frag.trim();
    let rest = s.strip_prefix('L').or_else(|| s.strip_prefix('l'));
    let Some(rest) = rest else {
        return (None, None);
    };
    if let Some((a, b)) = rest.split_once('-') {
        let start = a.parse::<u32>().ok();
        let end = b
            .strip_prefix('L')
            .or_else(|| b.strip_prefix('l'))
            .unwrap_or(b)
            .parse::<u32>()
            .ok();
        (start, end)
    } else {
        let start = rest.parse::<u32>().ok();
        (start, start)
    }
}

fn is_sensitive_path(canonical: &StdPath) -> bool {
    for comp in canonical.components() {
        if let Component::Normal(name) = comp {
            let lower = name.to_string_lossy().to_ascii_lowercase();
            if matches!(lower.as_str(), ".ssh" | ".aws" | ".gnupg" | ".kube") {
                return true;
            }
        }
    }
    if let Some(fname) = canonical.file_name().and_then(|n| n.to_str()) {
        let lower = fname.to_ascii_lowercase();
        let sensitive_ext = canonical
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| {
                e.eq_ignore_ascii_case("pem")
                    || e.eq_ignore_ascii_case("key")
                    || e.eq_ignore_ascii_case("p12")
                    || e.eq_ignore_ascii_case("pfx")
            });
        if lower == ".env"
            || lower.starts_with(".env.")
            || lower == "auth.token"
            || lower == "relay.json"
            || lower == "apple-account.json"
            || lower == "credentials.json"
            || lower == ".npmrc"
            || lower == ".pypirc"
            || lower == ".netrc"
            || lower == ".git-credentials"
            || lower == "id_rsa"
            || lower == "id_ed25519"
            || sensitive_ext
        {
            return true;
        }
    }
    false
}

fn path_within_any_root(canonical: &StdPath, roots: &[PathBuf]) -> bool {
    roots.iter().any(|root| canonical.starts_with(root))
}

async fn collect_allowed_file_roots(state: &AppState) -> Vec<PathBuf> {
    let mut roots = Vec::new();
    if let Some(home) = dirs::home_dir() {
        for sub in [
            home.join(".gemini").join("antigravity").join("brain"),
            home.join(".gemini").join("antigravity").join("knowledge"),
            home.join(".gemini").join("antigravity").join("skills"),
            home.join(".agents").join("skills"),
        ] {
            if let Ok(c) = std::fs::canonicalize(sub) {
                roots.push(c);
            }
        }
    }
    let projects = state.runtime.list_projects().await;
    for proj in projects {
        if let Some(p) = proj.path
            && let Ok(c) = std::fs::canonicalize(p)
        {
            roots.push(c);
        }
    }
    if let Ok(cwd) = std::env::current_dir()
        && let Ok(c) = std::fs::canonicalize(cwd)
    {
        roots.push(c);
    }
    roots
}

fn classify_file_kind_and_mime(ext: &str) -> (&'static str, &'static str, &'static str) {
    match ext {
        "md" | "markdown" | "mdx" => ("markdown", "markdown", "text/markdown; charset=utf-8"),
        "mp4" | "m4v" => ("video", "video", "video/mp4"),
        "webm" => ("video", "video", "video/webm"),
        "mov" => ("video", "video", "video/quicktime"),
        "png" => ("image", "image", "image/png"),
        "jpg" | "jpeg" => ("image", "image", "image/jpeg"),
        "webp" => ("image", "image", "image/webp"),
        "gif" => ("image", "image", "image/gif"),
        "svg" => ("image", "image", "image/svg+xml"),
        "mp3" => ("audio", "audio", "audio/mpeg"),
        "wav" => ("audio", "audio", "audio/wav"),
        "m4a" | "aac" => ("audio", "audio", "audio/mp4"),
        "ogg" => ("audio", "audio", "audio/ogg"),
        "pdf" => ("pdf", "pdf", "application/pdf"),
        "rs" => ("code", "rust", "text/plain; charset=utf-8"),
        "ts" => ("code", "typescript", "text/plain; charset=utf-8"),
        "tsx" => ("code", "tsx", "text/plain; charset=utf-8"),
        "js" | "mjs" | "cjs" => ("code", "javascript", "text/plain; charset=utf-8"),
        "jsx" => ("code", "jsx", "text/plain; charset=utf-8"),
        "py" => ("code", "python", "text/plain; charset=utf-8"),
        "go" => ("code", "go", "text/plain; charset=utf-8"),
        "json" | "jsonc" => ("code", "json", "application/json; charset=utf-8"),
        "yaml" | "yml" => ("code", "yaml", "text/plain; charset=utf-8"),
        "css" | "scss" => ("code", "css", "text/css; charset=utf-8"),
        "html" | "htm" | "xml" => ("code", "html", "text/plain; charset=utf-8"),
        "sql" => ("code", "sql", "text/plain; charset=utf-8"),
        "sh" | "bash" | "zsh" | "ps1" | "bat" | "cmd" => {
            ("code", "bash", "text/plain; charset=utf-8")
        }
        "diff" | "patch" => ("code", "diff", "text/plain; charset=utf-8"),
        "swift" | "kt" | "java" | "c" | "cpp" | "cc" | "h" | "hpp" | "cs" | "toml" | "ini"
        | "cfg" | "conf" | "txt" | "log" | "csv" | "jsonl" => {
            ("code", "plaintext", "text/plain; charset=utf-8")
        }
        _ => ("binary", "binary", "application/octet-stream"),
    }
}

fn parse_single_byte_range(header_val: &str, total_len: u64) -> Option<(u64, u64)> {
    let spec = header_val.trim().strip_prefix("bytes=")?;
    let first = spec.split(',').next()?.trim();
    let (start_s, end_s) = first.split_once('-')?;
    if total_len == 0 {
        return None;
    }
    if start_s.is_empty() {
        let suffix: u64 = end_s.parse().ok()?;
        if suffix == 0 {
            return None;
        }
        let start = total_len.saturating_sub(suffix);
        return Some((start, total_len - 1));
    }
    let start: u64 = start_s.parse().ok()?;
    if start >= total_len {
        return None;
    }
    let end = if end_s.is_empty() {
        total_len - 1
    } else {
        end_s.parse::<u64>().ok()?.min(total_len - 1)
    };
    if end < start {
        return None;
    }
    Some((start, end))
}

async fn resolve_authorized_file(
    state: &AppState,
    raw_path: &str,
) -> Result<(PathBuf, Option<u32>, Option<u32>), (StatusCode, &'static str)> {
    let (parsed, start_line, end_line) = parse_local_file_reference(raw_path);
    if parsed.as_os_str().is_empty() {
        return Err((StatusCode::BAD_REQUEST, "Đường dẫn tệp không hợp lệ."));
    }
    let canonical = std::fs::canonicalize(&parsed)
        .map_err(|_| (StatusCode::NOT_FOUND, "Không tìm thấy tệp trên máy tính."))?;
    if !canonical.is_file() {
        return Err((
            StatusCode::BAD_REQUEST,
            "Đường dẫn không trỏ tới một tệp hợp lệ.",
        ));
    }
    if is_sensitive_path(&canonical) {
        return Err((
            StatusCode::FORBIDDEN,
            "Tệp này nằm trong danh sách bảo mật không cho xem từ xa.",
        ));
    }
    let roots = collect_allowed_file_roots(state).await;
    if !path_within_any_root(&canonical, &roots) {
        return Err((
            StatusCode::FORBIDDEN,
            "Tệp nằm ngoài các thư mục dự án hoặc vùng tạo tác được phép truy cập.",
        ));
    }
    Ok((canonical, start_line, end_line))
}

pub(crate) async fn api_file_preview(
    State(state): State<AppState>,
    Query(query): Query<LocalFileQuery>,
) -> Response {
    let (canonical, start_line, end_line) = match resolve_authorized_file(&state, &query.path).await
    {
        Ok(v) => v,
        Err((status, msg)) => return (status, Json(json!({ "error": msg }))).into_response(),
    };

    let Ok(meta) = tokio::fs::metadata(&canonical).await else {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Không đọc được thông tin tệp." })),
        )
            .into_response();
    };
    let size_bytes = meta.len();
    let file_name = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file")
        .to_string();
    let ext = canonical
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    let (kind, language, mime) = classify_file_kind_and_mime(&ext);

    let display_path = canonical
        .to_string_lossy()
        .trim_start_matches(r"\\?\")
        .replace('\\', "/");
    let stream_url = format!(
        "/api/files/raw?path={}",
        percent_encode_query_value(&display_path)
    );

    let mut text: Option<String> = None;
    let mut truncated = false;

    if kind == "markdown" || kind == "code" {
        match tokio::fs::File::open(&canonical).await {
            Ok(file) => {
                let mut buf = Vec::with_capacity((size_bytes as usize).min(MAX_PREVIEW_TEXT_BYTES));
                let mut reader = file.take((MAX_PREVIEW_TEXT_BYTES + 1) as u64);
                if reader.read_to_end(&mut buf).await.is_ok() {
                    if buf.len() > MAX_PREVIEW_TEXT_BYTES {
                        buf.truncate(MAX_PREVIEW_TEXT_BYTES);
                        truncated = true;
                    }
                    text = Some(String::from_utf8_lossy(&buf).into_owned());
                }
            }
            Err(_) => {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({ "error": "Không đọc được nội dung tệp." })),
                )
                    .into_response();
            }
        }
    }

    Json(json!({
        "path": display_path,
        "fileName": file_name,
        "ext": ext,
        "kind": kind,
        "language": language,
        "mime": mime,
        "sizeBytes": size_bytes,
        "text": text,
        "truncated": truncated,
        "streamUrl": stream_url,
        "startLine": start_line,
        "endLine": end_line,
    }))
    .into_response()
}

/// Streams a local file with full HTTP `Range` (`206 Partial Content`) support so iOS Safari /
/// `WKWebView` `<video playsInline>` plays and scrubs `.mp4`/`.mov` files natively from the laptop.
pub(crate) async fn api_file_raw(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<LocalFileQuery>,
) -> Response {
    let (canonical, _, _) = match resolve_authorized_file(&state, &query.path).await {
        Ok(v) => v,
        Err((status, msg)) => return (status, Json(json!({ "error": msg }))).into_response(),
    };

    let Ok(mut file) = tokio::fs::File::open(&canonical).await else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let Ok(meta) = file.metadata().await else {
        return StatusCode::INTERNAL_SERVER_ERROR.into_response();
    };
    let total_len = meta.len();
    let ext = canonical
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    let (_, _, mime) = classify_file_kind_and_mime(&ext);

    let range_header = headers.get(header::RANGE).and_then(|v| v.to_str().ok());

    let (status, start, end) = if let Some(rh) = range_header {
        let Some((s, e)) = parse_single_byte_range(rh, total_len) else {
            let mut resp = StatusCode::RANGE_NOT_SATISFIABLE.into_response();
            if let Ok(v) = HeaderValue::from_str(&format!("bytes */{total_len}")) {
                resp.headers_mut().insert(header::CONTENT_RANGE, v);
            }
            return resp;
        };
        (StatusCode::PARTIAL_CONTENT, s, e)
    } else if total_len == 0 {
        return (
            StatusCode::OK,
            [
                (header::CONTENT_TYPE, HeaderValue::from_static(mime)),
                (header::ACCEPT_RANGES, HeaderValue::from_static("bytes")),
                (header::CONTENT_LENGTH, HeaderValue::from_static("0")),
            ],
            Body::empty(),
        )
            .into_response();
    } else {
        (StatusCode::OK, 0, total_len - 1)
    };

    let content_len = end - start + 1;
    if start > 0 && file.seek(std::io::SeekFrom::Start(start)).await.is_err() {
        return StatusCode::INTERNAL_SERVER_ERROR.into_response();
    }

    let body_stream = stream::unfold((file, content_len), |(mut f, mut remaining)| async move {
        if remaining == 0 {
            return None;
        }
        let to_read = (remaining as usize).min(RAW_STREAM_CHUNK_BYTES);
        let mut buf = vec![0u8; to_read];
        match f.read(&mut buf).await {
            Ok(0) => None,
            Ok(n) => {
                buf.truncate(n);
                remaining -= n as u64;
                Some((
                    Ok::<axum::body::Bytes, std::io::Error>(axum::body::Bytes::from(buf)),
                    (f, remaining),
                ))
            }
            Err(err) => Some((Err(err), (f, 0))),
        }
    });

    let mut resp = (status, Body::from_stream(body_stream)).into_response();
    let h = resp.headers_mut();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_static(mime));
    h.insert(header::ACCEPT_RANGES, HeaderValue::from_static("bytes"));
    h.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("private, max-age=300"),
    );
    h.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    if let Ok(v) = HeaderValue::from_str(&content_len.to_string()) {
        h.insert(header::CONTENT_LENGTH, v);
    }
    if status == StatusCode::PARTIAL_CONTENT
        && let Ok(v) = HeaderValue::from_str(&format!("bytes {start}-{end}/{total_len}"))
    {
        h.insert(header::CONTENT_RANGE, v);
    }
    resp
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
    match state
        .runtime
        .send_or_queue_prompt(&id, body.text, body.images)
        .await
    {
        Ok(gravity_core::SendPromptOutcome::Sent) => (
            StatusCode::ACCEPTED,
            Json(json!({ "ok": true, "queued": false })),
        )
            .into_response(),
        Ok(gravity_core::SendPromptOutcome::Queued(queued)) => (
            StatusCode::ACCEPTED,
            Json(json!({ "ok": true, "queued": true, "queuedMessages": queued })),
        )
            .into_response(),
        Err(err) => map_core_error(&err),
    }
}

#[derive(Deserialize)]
pub(crate) struct UpdateQueuedBody {
    text: String,
}

pub(crate) async fn api_update_queued_message(
    State(state): State<AppState>,
    Path((id, qid)): Path<(String, String)>,
    Json(body): Json<UpdateQueuedBody>,
) -> Response {
    match state
        .runtime
        .update_queued_message(&id, &qid, body.text)
        .await
    {
        Ok(queued) => Json(json!({ "ok": true, "queuedMessages": queued })).into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_delete_queued_message(
    State(state): State<AppState>,
    Path((id, qid)): Path<(String, String)>,
) -> Response {
    match state.runtime.remove_queued_message(&id, &qid).await {
        Ok(queued) => Json(json!({ "ok": true, "queuedMessages": queued })).into_response(),
        Err(err) => map_core_error(&err),
    }
}

#[derive(Deserialize)]
pub(crate) struct MoveQueuedBody {
    direction: String,
}

pub(crate) async fn api_send_queued_now(
    State(state): State<AppState>,
    Path((id, qid)): Path<(String, String)>,
) -> Response {
    match state.runtime.send_queued_now(&id, &qid).await {
        Ok(queued) => (
            StatusCode::ACCEPTED,
            Json(json!({ "ok": true, "queuedMessages": queued })),
        )
            .into_response(),
        Err(err) => map_core_error(&err),
    }
}

pub(crate) async fn api_move_queued_message(
    State(state): State<AppState>,
    Path((id, qid)): Path<(String, String)>,
    Json(body): Json<MoveQueuedBody>,
) -> Response {
    match state
        .runtime
        .move_queued_message(&id, &qid, &body.direction)
        .await
    {
        Ok(queued) => Json(json!({ "ok": true, "queuedMessages": queued })).into_response(),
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
        h.insert(
            header::ACCEPT_ENCODING,
            HeaderValue::from_static("br, gzip, deflate"),
        );
        assert!(accepts_gzip(&h));
        h.insert(
            header::ACCEPT_ENCODING,
            HeaderValue::from_static("identity"),
        );
        assert!(!accepts_gzip(&h));
    }

    #[test]
    fn precompresses_large_json_payloads_losslessly() {
        let payload =
            "{\"items\":[".to_string() + &"{\"text\":\"hello world\"},".repeat(120) + "]}";
        let gz = compress_gzip_fast(payload.as_bytes()).expect("expected gzip output");
        assert!(gz.len() < payload.len());
        let mut dec = GzDecoder::new(&gz[..]);
        let mut restored = String::new();
        dec.read_to_string(&mut restored).unwrap();
        assert_eq!(restored, payload);
    }

    #[test]
    fn parses_file_uris_line_ranges_and_blocks_sensitive_files() {
        let (p, s, e) =
            parse_local_file_reference("file:///C:/Users/Admin/My%20Docs/report.md#L12-L34");
        assert_eq!(p, PathBuf::from("C:/Users/Admin/My Docs/report.md"));
        assert_eq!(s, Some(12));
        assert_eq!(e, Some(34));

        let (p2, s2, e2) = parse_local_file_reference("file:///Users/me/demo.mp4");
        assert_eq!(p2, PathBuf::from("/Users/me/demo.mp4"));
        assert_eq!(s2, None);
        assert_eq!(e2, None);

        assert!(is_sensitive_path(StdPath::new("C:/project/.env")));
        assert!(is_sensitive_path(StdPath::new("C:/project/.env.local")));
        assert!(is_sensitive_path(StdPath::new(
            "C:/Users/Admin/.ssh/id_rsa"
        )));
        assert!(is_sensitive_path(StdPath::new(
            "C:/Users/Admin/.gravity-hub/auth.token"
        )));
        assert!(is_sensitive_path(StdPath::new(
            "C:/Users/Admin/.gravity-hub/relay.json"
        )));
        assert!(is_sensitive_path(StdPath::new("C:/Users/Admin/.npmrc")));
        assert!(!is_sensitive_path(StdPath::new("C:/Users/Admin/report.md")));
        assert!(!is_sensitive_path(StdPath::new("E:/Sach/Test/demo.mp4")));
    }

    #[test]
    fn parses_http_byte_ranges_for_ios_video_streaming() {
        assert_eq!(parse_single_byte_range("bytes=0-1", 1000), Some((0, 1)));
        assert_eq!(
            parse_single_byte_range("bytes=500-", 1000),
            Some((500, 999))
        );
        assert_eq!(
            parse_single_byte_range("bytes=-100", 1000),
            Some((900, 999))
        );
        assert_eq!(
            parse_single_byte_range("bytes=0-99999", 1000),
            Some((0, 999))
        );
        assert_eq!(parse_single_byte_range("bytes=1000-1005", 1000), None);
    }
}
