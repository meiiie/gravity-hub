pub mod assets;
pub mod auth;
mod handlers;
mod ws;

use std::net::{IpAddr, SocketAddr, UdpSocket};
use std::sync::Arc;

use axum::extract::{Extension, Request, State};
use axum::http::StatusCode;
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use gravity_core::HubRuntime;
use serde_json::json;
use tower_http::compression::CompressionLayer;
use tower_http::trace::TraceLayer;

pub use auth::{AuthConfig, SESSION_COOKIE_NAME};
use handlers::SessionJsonCache;

#[derive(Clone, Debug)]
pub struct NetworkInfo {
    pub bind_addr: SocketAddr,
    pub lan_origin: Option<String>,
    pub public_origin: Option<String>,
    pub is_loopback_only: bool,
}

impl NetworkInfo {
    pub fn from_bind(bind_addr: SocketAddr, public_url: Option<String>) -> Self {
        let is_loopback_only = bind_addr.ip().is_loopback();
        let lan_origin = detect_lan_ipv4().map(|ip| format!("http://{ip}:{}", bind_addr.port()));
        let public_origin = public_url
            .map(|u| u.trim().trim_end_matches('/').to_string())
            .filter(|u| !u.is_empty());
        Self {
            bind_addr,
            lan_origin,
            public_origin,
            is_loopback_only,
        }
    }
}

fn detect_lan_ipv4() -> Option<IpAddr> {
    let sock = UdpSocket::bind("0.0.0.0:0").ok()?;
    sock.connect("1.1.1.1:80").ok()?;
    let ip = sock.local_addr().ok()?.ip();
    match ip {
        IpAddr::V4(v4) if !v4.is_loopback() && !v4.is_link_local() && !v4.is_unspecified() => {
            Some(IpAddr::V4(v4))
        }
        _ => None,
    }
}

#[derive(Clone)]
pub struct AppState {
    pub runtime: Arc<HubRuntime>,
    pub auth: AuthConfig,
    pub network: NetworkInfo,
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
        .route("/api/auth/pair-info", get(handlers::auth_pair_info))
        .route("/api/health", get(handlers::api_health))
        .route(
            "/api/projects",
            get(handlers::api_list_projects).post(handlers::api_pin_project),
        )
        .route("/api/projects/{key}", delete(handlers::api_unpin_project))
        .route("/api/customizations", get(handlers::api_customizations))
        .route("/api/usage", get(handlers::api_usage))
        .route(
            "/api/settings",
            get(handlers::api_get_settings).put(handlers::api_update_settings),
        )
        .route("/api/workspace/files", get(handlers::api_workspace_files))
        .route("/api/workspace/git", get(handlers::api_workspace_git))
        .route("/api/sync", post(handlers::api_sync))
        .route("/api/sessions", post(handlers::api_create_session))
        .route("/api/sessions/{id}", get(handlers::api_get_session))
        .route(
            "/api/sessions/{id}/media/{filename}",
            get(handlers::api_get_session_media),
        )
        .route(
            "/api/sessions/{id}/attach",
            post(handlers::api_attach_session),
        )
        .route(
            "/api/sessions/{id}/prompt",
            post(handlers::api_send_prompt),
        )
        .route(
            "/api/sessions/{id}/cancel",
            post(handlers::api_cancel_turn),
        )
        .route("/api/sessions/{id}/config", post(handlers::api_set_config))
        .route(
            "/api/approvals/{request_id}",
            post(handlers::api_respond_approval),
        )
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            auth_middleware,
        ));

    Router::new()
        .route("/healthz", get(handlers::healthz))
        .route("/api/auth/pair", post(handlers::auth_pair))
        .route("/api/auth/status", get(handlers::auth_status))
        .merge(protected_api)
        .route("/ws", get(ws::ws_handler))
        .fallback(assets::serve_static)
        .layer(Extension(SessionJsonCache::default()))
        .layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}
