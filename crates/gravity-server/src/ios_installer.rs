use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use axum::Json;
use axum::extract::{Multipart, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use chrono::Utc;
use idevice::IdeviceService;
use idevice::amfi::AmfiClient;
use idevice::installation_proxy::InstallationProxyClient;
use idevice::lockdown::LockdownClient;
use idevice::provider::IdeviceProvider;
use idevice::usbmuxd::{Connection as UsbmuxdConnKind, UsbmuxdAddr, UsbmuxdConnection};
use isideload::anisette::remote_v3::RemoteV3AnisetteProvider;
use isideload::auth::apple_account::{
    AppleAccount, TrustedNumber, TwoFactorCallbackParams, TwoFactorCallbackResponse,
};
use isideload::dev::developer_session::DeveloperSession;
use isideload::sideload::builder::{ExtensionsBehavior, ExtensionsBehaviorSelection, MaxCertsBehavior};
use isideload::sideload::{SideloaderBuilder, TeamSelection};
use isideload::util::callbacks::{ExtensionsBehaviorCallbackBox, MaxCertsCallbackBox};
use isideload::util::keyring_storage::KeyringStorage;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use tokio::sync::{Mutex, RwLock, oneshot};
use tracing::{info, warn};

use crate::AppState;

const MAX_IPA_BYTES: usize = 120 * 1024 * 1024;
const GRAVITYHUB_BUNDLE_PREFIX: &str = "local.gravityhub.remote";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectedIosDevice {
    pub udid: String,
    pub name: String,
    pub ios_version: Option<String>,
    pub product_type: Option<String>,
    pub connection_type: String,
    pub paired: bool,
    pub developer_mode: Option<bool>,
    pub installed_version: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalIpaInfo {
    pub path: String,
    pub file_name: String,
    pub size_bytes: u64,
    pub sha256_short: String,
    pub updated_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TwoFactorPromptView {
    pub sms: bool,
    pub unknown: bool,
    pub last_error: Option<String>,
    pub selected_number_id: Option<u32>,
    pub numbers: Vec<TrustedNumber>,
}

impl From<TwoFactorCallbackParams> for TwoFactorPromptView {
    fn from(p: TwoFactorCallbackParams) -> Self {
        Self {
            sms: p.sms,
            unknown: p.unknown,
            last_error: p.last_error,
            selected_number_id: p.selected_number_id,
            numbers: p.numbers,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallStepView {
    pub id: String,
    pub label: String,
    pub status: String,
    pub detail: Option<String>,
}

fn default_install_steps() -> Vec<InstallStepView> {
    vec![
        InstallStepView {
            id: "device".to_string(),
            label: "Kiểm tra iPhone & kết nối USB".to_string(),
            status: "todo".to_string(),
            detail: None,
        },
        InstallStepView {
            id: "devmode".to_string(),
            label: "Chế độ nhà phát triển (Developer Mode)".to_string(),
            status: "todo".to_string(),
            detail: None,
        },
        InstallStepView {
            id: "account".to_string(),
            label: "Đăng nhập Apple ID & xác thực 2FA".to_string(),
            status: "todo".to_string(),
            detail: None,
        },
        InstallStepView {
            id: "sign".to_string(),
            label: "Tạo chứng chỉ & ký GravityHub.ipa".to_string(),
            status: "todo".to_string(),
            detail: None,
        },
        InstallStepView {
            id: "install".to_string(),
            label: "Cài đặt qua USB & xác minh trên máy".to_string(),
            status: "todo".to_string(),
            detail: None,
        },
    ]
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IosInstallJobSnapshot {
    pub phase: String,
    pub progress_pct: u8,
    pub message: String,
    pub device_udid: Option<String>,
    pub device_name: Option<String>,
    pub installed_version: Option<String>,
    pub devmode_needs_manual_toggle: bool,
    pub steps: Vec<InstallStepView>,
    pub two_factor: Option<TwoFactorPromptView>,
    pub error: Option<String>,
    pub updated_at: String,
}

impl Default for IosInstallJobSnapshot {
    fn default() -> Self {
        Self {
            phase: "idle".to_string(),
            progress_pct: 0,
            message: String::new(),
            device_udid: None,
            device_name: None,
            installed_version: None,
            devmode_needs_manual_toggle: false,
            steps: default_install_steps(),
            two_factor: None,
            error: None,
            updated_at: Utc::now().to_rfc3339(),
        }
    }
}

#[derive(Clone)]
pub struct IosInstallerState {
    data_dir: PathBuf,
    job: Arc<RwLock<IosInstallJobSnapshot>>,
    pending_2fa: Arc<Mutex<Option<oneshot::Sender<TwoFactorCallbackResponse>>>>,
    active_lock: Arc<Mutex<bool>>,
}

impl IosInstallerState {
    pub fn new(data_dir: PathBuf) -> Self {
        Self {
            data_dir,
            job: Arc::new(RwLock::new(IosInstallJobSnapshot::default())),
            pending_2fa: Arc::new(Mutex::new(None)),
            active_lock: Arc::new(Mutex::new(false)),
        }
    }

    pub fn ipa_storage_path(&self) -> PathBuf {
        self.data_dir.join("ios").join("GravityHub.ipa")
    }

    pub async fn snapshot(&self) -> IosInstallJobSnapshot {
        self.job.read().await.clone()
    }

    async fn update_step(&self, step_id: &str, status: &str, detail: Option<String>) {
        let mut g = self.job.write().await;
        if let Some(step) = g.steps.iter_mut().find(|s| s.id == step_id) {
            step.status = status.to_string();
            step.detail = detail;
        }
        g.updated_at = Utc::now().to_rfc3339();
    }

    async fn set_job(
        &self,
        phase: &str,
        progress_pct: u8,
        message: impl Into<String>,
        two_factor: Option<TwoFactorPromptView>,
        error: Option<String>,
    ) {
        let mut g = self.job.write().await;
        g.phase = phase.to_string();
        g.progress_pct = progress_pct;
        g.message = message.into();
        g.two_factor = two_factor;
        g.error = error;
        g.updated_at = Utc::now().to_rfc3339();
    }

    pub fn find_local_ipa(&self) -> Option<LocalIpaInfo> {
        let mut candidates = vec![self.ipa_storage_path()];
        if let Ok(cwd) = std::env::current_dir() {
            candidates.push(cwd.join(".local").join("ios-release").join("GravityHub.ipa"));
        }
        if let Some(dl) = dirs::download_dir() {
            candidates.push(dl.join("GravityHub.ipa"));
        }

        for path in candidates {
            if let Ok(meta) = std::fs::metadata(&path)
                && meta.is_file()
                && meta.len() > 1024
            {
                let sha256_short = compute_sha256_prefix(&path).unwrap_or_default();
                let updated_at = meta.modified().ok().map(|t| {
                    let dt: chrono::DateTime<Utc> = t.into();
                    dt.to_rfc3339()
                });
                let file_name = path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("GravityHub.ipa")
                    .to_string();
                return Some(LocalIpaInfo {
                    path: path.to_string_lossy().to_string(),
                    file_name,
                    size_bytes: meta.len(),
                    sha256_short,
                    updated_at,
                });
            }
        }
        None
    }
}

fn compute_sha256_prefix(path: &Path) -> Option<String> {
    let bytes = std::fs::read(path).ok()?;
    let mut hasher = Sha256::new();
    hasher.update(&bytes);
    let digest = hex::encode(hasher.finalize());
    Some(digest.chars().take(12).collect())
}

async fn query_developer_mode(provider: &impl IdeviceProvider) -> Option<bool> {
    let Ok(Ok(mut amfi)) =
        tokio::time::timeout(Duration::from_secs(2), AmfiClient::connect(provider)).await
    else {
        return None;
    };
    tokio::time::timeout(Duration::from_secs(2), amfi.get_developer_mode_status())
        .await
        .ok()
        .and_then(Result::ok)
}

async fn query_installed_gravityhub_version(provider: &impl IdeviceProvider) -> Option<String> {
    let Ok(Ok(mut proxy)) =
        tokio::time::timeout(Duration::from_secs(2), InstallationProxyClient::connect(provider))
            .await
    else {
        return None;
    };
    let Ok(Ok(apps)) =
        tokio::time::timeout(Duration::from_secs(3), proxy.get_apps(Some("User"), None)).await
    else {
        return None;
    };
    for (bundle_id, info) in apps {
        if bundle_id == GRAVITYHUB_BUNDLE_PREFIX
            || bundle_id.starts_with(&format!("{GRAVITYHUB_BUNDLE_PREFIX}."))
        {
            let ver = info
                .as_dictionary()
                .and_then(|d| d.get("CFBundleShortVersionString"))
                .and_then(|v| v.as_string())
                .unwrap_or("0.1.0");
            return Some(ver.to_string());
        }
    }
    None
}

async fn probe_connected_devices() -> (bool, Vec<ConnectedIosDevice>) {
    let conn_res = tokio::time::timeout(Duration::from_secs(2), UsbmuxdConnection::default()).await;
    let Ok(Ok(mut usbmuxd)) = conn_res else {
        return (false, Vec::new());
    };
    let devs_res = tokio::time::timeout(Duration::from_secs(2), usbmuxd.get_devices()).await;
    let Ok(Ok(devs)) = devs_res else {
        return (true, Vec::new());
    };

    let Ok(addr) = UsbmuxdAddr::from_env_var() else {
        return (true, Vec::new());
    };

    let mut out = Vec::with_capacity(devs.len());
    for dev in devs {
        let conn_type = match dev.connection_type {
            UsbmuxdConnKind::Usb => "usb",
            UsbmuxdConnKind::Network(_) => "wifi",
            UsbmuxdConnKind::Unknown(_) => "other",
        }
        .to_string();

        let provider = dev.to_provider(addr.clone(), "gravityhub-probe");
        let mut name = format!("iOS ({})", &dev.udid[..dev.udid.len().min(8)]);
        let mut ios_version = None;
        let mut product_type = None;
        let mut paired = false;

        if let Ok(Ok(mut lockdown)) =
            tokio::time::timeout(Duration::from_secs(2), LockdownClient::connect(&provider)).await
        {
            if let Ok(Ok(pairing)) =
                tokio::time::timeout(Duration::from_secs(2), provider.get_pairing_file()).await
                && tokio::time::timeout(Duration::from_secs(2), lockdown.start_session(&pairing))
                    .await
                    .is_ok_and(|r| r.is_ok())
            {
                paired = true;
            }
            if let Ok(Ok(val)) = tokio::time::timeout(
                Duration::from_secs(1),
                lockdown.get_value(Some("DeviceName"), None),
            )
            .await
                && let Some(s) = val.as_string()
                && !s.trim().is_empty()
            {
                name = s.to_string();
            }
            if let Ok(Ok(val)) = tokio::time::timeout(
                Duration::from_secs(1),
                lockdown.get_value(Some("ProductVersion"), None),
            )
            .await
                && let Some(s) = val.as_string()
            {
                ios_version = Some(s.to_string());
            }
            if let Ok(Ok(val)) = tokio::time::timeout(
                Duration::from_secs(1),
                lockdown.get_value(Some("ProductType"), None),
            )
            .await
                && let Some(s) = val.as_string()
            {
                product_type = Some(s.to_string());
            }
        }

        let (developer_mode, installed_version) = if paired {
            tokio::join!(
                query_developer_mode(&provider),
                query_installed_gravityhub_version(&provider)
            )
        } else {
            (None, None)
        };

        // Deduplicate USB + Wi-Fi entries for the same UDID, preferring USB
        if let Some(existing) = out.iter_mut().find(|d: &&mut ConnectedIosDevice| d.udid == dev.udid) {
            if conn_type == "usb" {
                existing.connection_type = conn_type;
                existing.paired = existing.paired || paired;
                if existing.ios_version.is_none() {
                    existing.ios_version = ios_version;
                }
                if existing.developer_mode.is_none() {
                    existing.developer_mode = developer_mode;
                }
                if existing.installed_version.is_none() {
                    existing.installed_version = installed_version;
                }
            }
        } else {
            out.push(ConnectedIosDevice {
                udid: dev.udid,
                name,
                ios_version,
                product_type,
                connection_type: conn_type,
                paired,
                developer_mode,
                installed_version,
            });
        }
    }

    (true, out)
}

fn friendly_vietnamese_error(raw: &str) -> String {
    let lower = raw.to_ascii_lowercase();
    if lower.contains("invalid apple id")
        || lower.contains("wrong password")
        || lower.contains("-20101")
        || lower.contains("incorrect")
    {
        return "Sai Apple ID hoặc mật khẩu. Hãy kiểm tra lại rồi thử lại.".to_string();
    }
    if lower.contains("maximum number of apps") || lower.contains("3 apps") || lower.contains("7460") {
        return "Apple ID miễn phí chỉ cho cài tối đa 3 app tự ký cùng lúc. Hãy gỡ bớt 1 app sideload trên iPhone rồi cài lại.".to_string();
    }
    if lower.contains("pairing") || lower.contains("trust") || lower.contains("lockdown") {
        return "iPhone chưa tin cậy máy tính này hoặc đang khóa màn hình. Hãy mở khóa iPhone, chọn 'Tin cậy máy tính này' rồi thử lại.".to_string();
    }
    if lower.contains("developer mode") {
        return "Cần bật Chế độ nhà phát triển (Cài đặt → Quyền riêng tư & Bảo mật → Chế độ nhà phát triển) trên iPhone.".to_string();
    }
    if lower.contains("usbmux") || lower.contains("no device") {
        return "Không tìm thấy iPhone/iPad qua USB. Hãy kiểm tra cáp và đảm bảo ứng dụng Apple Devices (Microsoft Store) đã cài đặt.".to_string();
    }
    if lower.contains("aborted") || lower.contains("cancelled") {
        return "Đã hủy phiên cài đặt.".to_string();
    }
    raw.to_string()
}

pub(crate) async fn api_ios_status(State(state): State<AppState>) -> impl IntoResponse {
    let (usbmuxd_available, devices) = probe_connected_devices().await;
    let ipa = state.ios_installer.find_local_ipa();
    let job = state.ios_installer.snapshot().await;
    Json(json!({
        "usbmuxdAvailable": usbmuxd_available,
        "devices": devices,
        "ipa": ipa,
        "job": job,
    }))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RevealDevModeBody {
    udid: String,
}

/// Poki-inspired helper: invokes Apple's `amfi` lockdown service to reveal the hidden
/// Developer Mode switch in iOS Settings -> Privacy & Security (and turns it on directly
/// if the device has no passcode).
pub(crate) async fn api_ios_reveal_devmode(Json(body): Json<RevealDevModeBody>) -> Response {
    let udid = body.udid.trim();
    let Ok(mut usbmuxd) = UsbmuxdConnection::default().await else {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({ "error": "Không kết nối được dịch vụ Apple USB (usbmuxd)." })),
        )
            .into_response();
    };
    let Ok(devs) = usbmuxd.get_devices().await else {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({ "error": "Không đọc được danh sách thiết bị USB." })),
        )
            .into_response();
    };
    let Some(target) = devs.into_iter().find(|d| d.udid == udid) else {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Không tìm thấy iPhone/iPad đang cắm cáp." })),
        )
            .into_response();
    };
    let Ok(addr) = UsbmuxdAddr::from_env_var() else {
        return StatusCode::INTERNAL_SERVER_ERROR.into_response();
    };
    let provider = target.to_provider(addr, "gravityhub-devmode");

    if query_developer_mode(&provider).await == Some(true) {
        return Json(json!({
            "ok": true,
            "enabled": true,
            "message": "Chế độ nhà phát triển trên iPhone đã được bật sẵn."
        }))
        .into_response();
    }

    // amfid handles 1 command per connection, so open fresh connections just like Poki Setup.
    if let Ok(mut amfi) = AmfiClient::connect(&provider).await {
        let _ = amfi.reveal_developer_mode_option_in_ui().await;
    }

    let message = match AmfiClient::connect(&provider).await {
        Ok(mut amfi) => match amfi.enable_developer_mode().await {
            Ok(()) => "iPhone đang khởi động lại để bật Chế độ nhà phát triển. Khi máy lên lại, bấm Bật và nhập mật khẩu máy.",
            Err(err) => {
                let s = err.to_string().to_ascii_lowercase();
                if s.contains("passcode") || s.contains("locked") {
                    "Đã hiện mục Chế độ nhà phát triển trên iPhone! Hãy mở Cài đặt → Quyền riêng tư & Bảo mật → Chế độ nhà phát triển, gạt bật rồi khởi động lại máy."
                } else {
                    "Đã gửi lệnh hiện mục Chế độ nhà phát triển. Hãy kiểm tra Cài đặt → Quyền riêng tư & Bảo mật trên iPhone."
                }
            }
        },
        Err(_) => "Hãy mở khóa iPhone, bấm Tin cậy máy tính này rồi thử lại.",
    };

    Json(json!({
        "ok": true,
        "enabled": false,
        "message": message,
    }))
    .into_response()
}

pub(crate) async fn api_ios_upload_ipa(
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> Response {
    while let Ok(Some(field)) = multipart.next_field().await {
        let Ok(bytes) = field.bytes().await else {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": "Không đọc được file .ipa tải lên." })),
            )
                .into_response();
        };
        if bytes.len() < 4 || &bytes[0..4] != b"PK\x03\x04" {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": "File tải lên không phải định dạng .ipa hợp lệ." })),
            )
                .into_response();
        }
        if bytes.len() > MAX_IPA_BYTES {
            return (
                StatusCode::PAYLOAD_TOO_LARGE,
                Json(json!({ "error": "File .ipa vượt quá giới hạn 120 MB." })),
            )
                .into_response();
        }
        let target = state.ios_installer.ipa_storage_path();
        if let Some(parent) = target.parent()
            && let Err(err) = tokio::fs::create_dir_all(parent).await
        {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": format!("Không tạo được thư mục lưu .ipa: {err}") })),
            )
                .into_response();
        }
        if let Err(err) = tokio::fs::write(&target, &bytes).await {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": format!("Không lưu được file .ipa: {err}") })),
            )
                .into_response();
        }
        info!("stored uploaded GravityHub.ipa ({} bytes)", bytes.len());
        return Json(json!({
            "ok": true,
            "ipa": state.ios_installer.find_local_ipa(),
        }))
        .into_response();
    }

    (
        StatusCode::BAD_REQUEST,
        Json(json!({ "error": "Thiếu file .ipa trong yêu cầu tải lên." })),
    )
        .into_response()
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct FetchGithubIpaBody {
    #[serde(default)]
    repo: Option<String>,
}

pub(crate) async fn api_ios_fetch_github_ipa(
    State(state): State<AppState>,
    Json(body): Json<FetchGithubIpaBody>,
) -> Response {
    let target = state.ios_installer.ipa_storage_path();
    let Some(parent) = target.parent() else {
        return StatusCode::INTERNAL_SERVER_ERROR.into_response();
    };
    if let Err(err) = tokio::fs::create_dir_all(parent).await {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": err.to_string() })),
        )
            .into_response();
    }

    let tmp_dir = parent.join(format!("dl-{}", Utc::now().timestamp_millis()));
    let _ = tokio::fs::create_dir_all(&tmp_dir).await;

    let mut list_cmd = tokio::process::Command::new("gh");
    list_cmd.args([
        "run",
        "list",
        "--workflow",
        "ios-ipa.yml",
        "--status",
        "success",
        "--limit",
        "1",
        "--json",
        "databaseId",
    ]);
    if let Some(ref repo) = body.repo
        && !repo.trim().is_empty()
    {
        list_cmd.args(["--repo", repo.trim()]);
    }

    let list_out = match list_cmd.output().await {
        Ok(o) if o.status.success() => o.stdout,
        Ok(o) => {
            let _ = tokio::fs::remove_dir_all(&tmp_dir).await;
            let err_msg = String::from_utf8_lossy(&o.stderr).trim().to_string();
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({
                    "error": if err_msg.is_empty() {
                        "Không tìm thấy bản build GravityHub.ipa trên GitHub Actions.".to_string()
                    } else {
                        err_msg
                    }
                })),
            )
                .into_response();
        }
        Err(err) => {
            let _ = tokio::fs::remove_dir_all(&tmp_dir).await;
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": format!("Không gọi được GitHub CLI (gh): {err}") })),
            )
                .into_response();
        }
    };

    let runs: Vec<serde_json::Value> = serde_json::from_slice(&list_out).unwrap_or_default();
    let Some(run_id) = runs
        .first()
        .and_then(|r| r.get("databaseId"))
        .and_then(serde_json::Value::as_u64)
    else {
        let _ = tokio::fs::remove_dir_all(&tmp_dir).await;
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Chưa có bản build thành công nào từ workflow ios-ipa.yml trên GitHub." })),
        )
            .into_response();
    };

    let mut dl_cmd = tokio::process::Command::new("gh");
    dl_cmd.args([
        "run",
        "download",
        &run_id.to_string(),
        "-n",
        "GravityHub-iOS-unsigned",
        "-D",
    ]);
    dl_cmd.arg(&tmp_dir);
    if let Some(ref repo) = body.repo
        && !repo.trim().is_empty()
    {
        dl_cmd.args(["--repo", repo.trim()]);
    }

    let dl_ok = dl_cmd.output().await;
    let downloaded_ipa = tmp_dir.join("GravityHub.ipa");
    if dl_ok.is_ok_and(|o| o.status.success()) && downloaded_ipa.is_file() {
        let _ = tokio::fs::copy(&downloaded_ipa, &target).await;
        let _ = tokio::fs::remove_dir_all(&tmp_dir).await;
        return Json(json!({
            "ok": true,
            "runId": run_id,
            "ipa": state.ios_installer.find_local_ipa(),
        }))
        .into_response();
    }

    let _ = tokio::fs::remove_dir_all(&tmp_dir).await;
    (
        StatusCode::INTERNAL_SERVER_ERROR,
        Json(json!({ "error": "Tải artifact GravityHub-iOS-unsigned từ GitHub thất bại." })),
    )
        .into_response()
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct StartInstallBody {
    udid: String,
    apple_id: String,
    password: String,
    #[serde(default)]
    ipa_path: Option<String>,
}

pub(crate) async fn api_ios_install_start(
    State(state): State<AppState>,
    Json(body): Json<StartInstallBody>,
) -> Response {
    let udid = body.udid.trim().to_string();
    let apple_id = body.apple_id.trim().to_string();
    let password = body.password;
    if udid.is_empty() || apple_id.is_empty() || password.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Vui lòng chọn thiết bị iPhone và nhập đủ Apple ID, mật khẩu." })),
        )
            .into_response();
    }

    let ipa_path = body
        .ipa_path
        .map(PathBuf::from)
        .filter(|p| p.is_file())
        .or_else(|| state.ios_installer.find_local_ipa().map(|i| PathBuf::from(i.path)));
    let Some(ipa_path) = ipa_path else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Chưa có file GravityHub.ipa. Hãy tải từ GitHub Actions hoặc chọn file .ipa trước." })),
        )
            .into_response();
    };

    let installer = state.ios_installer.clone();
    {
        let mut active = installer.active_lock.lock().await;
        if *active {
            return (
                StatusCode::CONFLICT,
                Json(json!({ "error": "Đang có một tiến trình cài đặt iOS chạy." })),
            )
                .into_response();
        }
        *active = true;
    }

    {
        let mut g = installer.job.write().await;
        *g = IosInstallJobSnapshot {
            phase: "authenticating".to_string(),
            progress_pct: 6,
            message: "Đang kiểm tra kết nối USB tới iPhone...".to_string(),
            device_udid: Some(udid.clone()),
            device_name: None,
            installed_version: None,
            devmode_needs_manual_toggle: false,
            steps: default_install_steps(),
            two_factor: None,
            error: None,
            updated_at: Utc::now().to_rfc3339(),
        };
    }

    tokio::spawn(async move {
        let res = run_ios_install_job(installer.clone(), udid, apple_id, password, ipa_path).await;
        match res {
            Ok((device_name, installed_version)) => {
                {
                    let mut g = installer.job.write().await;
                    g.device_name = Some(device_name);
                    g.installed_version = installed_version;
                }
                installer
                    .set_job(
                        "done",
                        100,
                        "Đã cài GravityHub lên iPhone thành công!",
                        None,
                        None,
                    )
                    .await;
            }
            Err(err_text) => {
                warn!("iOS install failed: {err_text}");
                let friendly = friendly_vietnamese_error(&err_text);
                {
                    let mut g = installer.job.write().await;
                    for step in &mut g.steps {
                        if step.status == "running" || step.status == "waiting" {
                            step.status = "error".to_string();
                            step.detail = Some(friendly.clone());
                        }
                    }
                }
                installer
                    .set_job("error", 0, "Cài đặt chưa hoàn tất", None, Some(friendly))
                    .await;
            }
        }
        *installer.pending_2fa.lock().await = None;
        *installer.active_lock.lock().await = false;
    });

    (
        StatusCode::ACCEPTED,
        Json(json!({ "ok": true, "job": state.ios_installer.snapshot().await })),
    )
        .into_response()
}

async fn run_ios_install_job(
    installer: IosInstallerState,
    udid: String,
    apple_id: String,
    password: String,
    ipa_path: PathBuf,
) -> Result<(String, Option<String>), String> {
    // Step 1: Verify target USB device is connected & paired
    installer
        .update_step("device", "running", Some("Đang kiểm tra cáp USB...".into()))
        .await;
    let mut usbmuxd = UsbmuxdConnection::default()
        .await
        .map_err(|e| format!("usbmuxd error: {e}"))?;
    let devs = usbmuxd
        .get_devices()
        .await
        .map_err(|e| format!("usbmuxd list devices failed: {e}"))?;
    let target_dev = devs
        .into_iter()
        .find(|d| d.udid == udid)
        .ok_or_else(|| "no device: Thiết bị iPhone đã bị rút cáp hoặc ngắt kết nối.".to_string())?;
    let addr = UsbmuxdAddr::from_env_var().map_err(|e| e.to_string())?;
    let provider = target_dev.to_provider(addr, "gravityhub-installer");

    let mut device_name = format!("iPhone ({})", &udid[..udid.len().min(8)]);
    if let Ok(mut lockdown) = LockdownClient::connect(&provider).await {
        if let Ok(pairing) = provider.get_pairing_file().await {
            let _ = lockdown.start_session(&pairing).await;
        }
        if let Ok(val) = lockdown.get_value(Some("DeviceName"), None).await
            && let Some(s) = val.as_string()
            && !s.trim().is_empty()
        {
            device_name = s.to_string();
        }
    }
    installer
        .update_step("device", "done", Some(device_name.clone()))
        .await;

    // Step 2: Poki-style Developer Mode check & automatic reveal in iOS Settings
    installer
        .update_step(
            "devmode",
            "running",
            Some("Kiểm tra Chế độ nhà phát triển...".into()),
        )
        .await;
    match query_developer_mode(&provider).await {
        Some(true) => {
            installer
                .update_step("devmode", "done", Some("Đã bật".into()))
                .await;
        }
        Some(false) => {
            if let Ok(mut amfi) = AmfiClient::connect(&provider).await {
                let _ = amfi.reveal_developer_mode_option_in_ui().await;
            }
            installer.job.write().await.devmode_needs_manual_toggle = true;
            installer
                .update_step(
                    "devmode",
                    "done",
                    Some("Đã mở mục cài đặt trên iPhone (cần gạt bật sau khi cài xong)".into()),
                )
                .await;
        }
        None => {
            installer
                .update_step("devmode", "done", Some("Bỏ qua kiểm tra (iOS cũ hoặc chưa sẵn sàng)".into()))
                .await;
        }
    }

    // Step 3: Authenticate Apple ID with interactive 2FA bridge
    installer
        .update_step("account", "running", Some("Đang đăng nhập Apple ID...".into()))
        .await;
    installer
        .set_job("authenticating", 16, "Đang đăng nhập Apple ID...", None, None)
        .await;

    let anisette = RemoteV3AnisetteProvider::default()
        .map_err(|e| format!("Không khởi tạo được Anisette V3: {e}"))?
        .set_serial_number("2".to_string());

    let inst_for_2fa = installer.clone();
    let two_factor_cb = move |params: TwoFactorCallbackParams| {
        let inst = inst_for_2fa.clone();
        async move {
            let (tx, rx) = oneshot::channel::<TwoFactorCallbackResponse>();
            *inst.pending_2fa.lock().await = Some(tx);
            let msg = if params.sms {
                "Apple đã gửi mã xác thực 6 số qua SMS."
            } else {
                "Apple đã gửi mã xác thực 6 số tới iPhone/iPad tin cậy của bạn."
            };
            inst.update_step("account", "waiting", Some(msg.into())).await;
            inst.set_job("waiting_2fa", 24, msg, Some(params.into()), None)
                .await;

            match rx.await {
                Ok(choice) => {
                    inst.update_step("account", "running", Some("Đang xác minh mã 2FA...".into()))
                        .await;
                    inst.set_job(
                        "authenticating",
                        30,
                        "Đang xác minh mã 2FA với Apple...",
                        None,
                        None,
                    )
                    .await;
                    Ok(choice)
                }
                Err(_) => Ok(TwoFactorCallbackResponse::Abort),
            }
        }
    };

    let mut account = AppleAccount::builder(&apple_id)
        .anisette_provider(anisette)
        .login(&password, two_factor_cb)
        .await
        .map_err(|e| format!("{e}"))?;
    drop(password);
    installer
        .update_step("account", "done", Some(apple_id.clone()))
        .await;

    // Step 4: Provision certificate & sign IPA
    installer
        .update_step("sign", "running", Some("Đang lấy chứng chỉ & ký gói...".into()))
        .await;
    installer
        .set_job(
            "provisioning",
            40,
            "Đang tạo phiên Apple Developer & chứng chỉ ký...",
            None,
            None,
        )
        .await;

    let dev_session = DeveloperSession::from_account(&mut account)
        .await
        .map_err(|e| format!("{e}"))?;

    let mut sideloader =
        SideloaderBuilder::<MaxCertsCallbackBox, ExtensionsBehaviorCallbackBox>::new(
            dev_session,
            apple_id,
        )
        .team_selection(TeamSelection::First)
        .max_certs_behavior(MaxCertsBehavior::Revoke)
        .extensions_behavior(ExtensionsBehaviorSelection::Fixed(
            ExtensionsBehavior::RegisterAll,
        ))
        .storage(Box::new(KeyringStorage::new("gravityhub".to_string())))
        .machine_name("GravityHub".to_string())
        .build();

    installer
        .set_job(
            "signing",
            48,
            "Đang ký gói GravityHub.ipa và đẩy qua cáp USB...",
            None,
            None,
        )
        .await;

    let inst_progress = installer.clone();
    let progress_cb = move |p: f32| {
        let inst = inst_progress.clone();
        async move {
            let pct = (48.0 + p.clamp(0.0, 1.0) * 48.0).round() as u8;
            if p < 0.45 {
                inst.update_step("sign", "running", Some(format!("Đang ký ({pct}%)")))
                    .await;
                inst.set_job("signing", pct, format!("Đang ký gói ứng dụng... ({pct}%)"), None, None)
                    .await;
            } else {
                inst.update_step("sign", "done", Some("Đã ký xong".into()))
                    .await;
                inst.update_step("install", "running", Some(format!("Đang đẩy qua USB ({pct}%)")))
                    .await;
                inst.set_job(
                    "installing",
                    pct,
                    format!("Đang cài GravityHub qua USB lên iPhone... ({pct}%)"),
                    None,
                    None,
                )
                .await;
            }
        }
    };

    sideloader
        .install_app(&provider, ipa_path, true, Some(progress_cb), None)
        .await
        .map_err(|e| format!("{e}"))?;

    // Step 5: Read back installed version directly from the iPhone (Poki verification rule!)
    let installed_version = query_installed_gravityhub_version(&provider).await;
    installer
        .update_step("sign", "done", Some("Đã ký xong".into()))
        .await;
    installer
        .update_step(
            "install",
            "done",
            Some(
                installed_version
                    .as_deref()
                    .map_or_else(|| "Đã cài lên iPhone".into(), |v| format!("Đã xác minh v{v}")),
            ),
        )
        .await;

    Ok((device_name, installed_version))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SubmitTwoFactorBody {
    action: String,
    #[serde(default)]
    code: Option<String>,
    #[serde(default)]
    number_id: Option<u32>,
}

pub(crate) async fn api_ios_install_2fa(
    State(state): State<AppState>,
    Json(body): Json<SubmitTwoFactorBody>,
) -> Response {
    let response = match body.action.as_str() {
        "submit" => {
            let code = body.code.unwrap_or_default().trim().to_string();
            if code.is_empty() {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(json!({ "error": "Vui lòng nhập mã xác thực 6 số." })),
                )
                    .into_response();
            }
            TwoFactorCallbackResponse::SubmitCode(code)
        }
        "resend" => TwoFactorCallbackResponse::ResendCode,
        "send_devices" => TwoFactorCallbackResponse::SendToDevices,
        "send_sms" => {
            let Some(id) = body.number_id else {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(json!({ "error": "Thiếu số điện thoại nhận SMS." })),
                )
                    .into_response();
            };
            TwoFactorCallbackResponse::SendSms(id)
        }
        "abort" => TwoFactorCallbackResponse::Abort,
        _ => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": "Hành động 2FA không hợp lệ." })),
            )
                .into_response();
        }
    };

    let sender = state.ios_installer.pending_2fa.lock().await.take();
    let Some(tx) = sender else {
        return (
            StatusCode::CONFLICT,
            Json(json!({ "error": "Hiện không có phiên chờ mã 2FA nào." })),
        )
            .into_response();
    };
    let _ = tx.send(response);
    Json(json!({ "ok": true })).into_response()
}

pub(crate) async fn api_ios_install_reset(State(state): State<AppState>) -> impl IntoResponse {
    if let Some(tx) = state.ios_installer.pending_2fa.lock().await.take() {
        let _ = tx.send(TwoFactorCallbackResponse::Abort);
    }
    let is_running = *state.ios_installer.active_lock.lock().await;
    if !is_running {
        *state.ios_installer.job.write().await = IosInstallJobSnapshot::default();
    }
    Json(json!({ "ok": true, "job": state.ios_installer.snapshot().await }))
}
