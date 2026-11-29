use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;

use clap::{Parser, Subcommand};
use gravity_adapter::{AgentAdapter, AntigravityAcpAdapter, discover_agy_binary};
use gravity_core::HubRuntime;
use gravity_server::{AppState, AuthConfig, IosInstallerState, NetworkInfo, build_router};
use gravity_vault::VaultRoots;
use tokio::sync::mpsc;
use tracing::{info, warn};
use tracing_subscriber::EnvFilter;

#[derive(Debug, Parser)]
#[command(
    name = "gravity-hub",
    version,
    about = "High-performance Rust remote control hub for Antigravity and multi-agent coding sessions"
)]
struct Cli {
    #[command(subcommand)]
    command: Option<Commands>,
}

#[derive(Debug, Subcommand)]
enum Commands {
    /// Start the `GravityHub` HTTP + WebSocket daemon
    Serve {
        /// Address to bind (default 127.0.0.1:7420)
        #[arg(long, env = "GRAVITY_HUB_BIND", default_value = "127.0.0.1:7420")]
        bind: SocketAddr,
        /// Optional explicit auth token (otherwise loaded/generated in .gravity-hub/auth.token)
        #[arg(long, env = "GRAVITY_HUB_TOKEN")]
        token: Option<String>,
        /// Optional explicit path to agy executable
        #[arg(long, env = "GRAVITY_HUB_AGY_BIN")]
        agy_bin: Option<PathBuf>,
        /// Data directory for `GravityHub` `SQLite` state & auth token
        #[arg(long, env = "GRAVITY_HUB_DATA_DIR")]
        data_dir: Option<PathBuf>,
        /// Optional external HTTPS origin (e.g. Cloudflare Tunnel or Tailscale URL) for QR pairing
        #[arg(long, env = "GRAVITY_HUB_PUBLIC_URL")]
        public_url: Option<String>,
    },
    /// Print the current pairing token path & discovered binaries
    Status {
        #[arg(long, env = "GRAVITY_HUB_AGY_BIN")]
        agy_bin: Option<PathBuf>,
    },
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let _ = rustls::crypto::ring::default_provider().install_default();
    let _ = isideload::init();

    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| EnvFilter::new("info,gravity_server=info,gravity_core=info")),
        )
        .init();

    let cli = Cli::parse();
    let command = cli.command.unwrap_or(Commands::Serve {
        bind: "127.0.0.1:7420".parse()?,
        token: std::env::var("GRAVITY_HUB_TOKEN").ok(),
        agy_bin: std::env::var("GRAVITY_HUB_AGY_BIN").ok().map(PathBuf::from),
        data_dir: std::env::var("GRAVITY_HUB_DATA_DIR")
            .ok()
            .map(PathBuf::from),
        public_url: std::env::var("GRAVITY_HUB_PUBLIC_URL").ok(),
    });

    match command {
        Commands::Status { agy_bin } => {
            let agy = discover_agy_binary(agy_bin.as_deref());
            let vault = VaultRoots::discover_default();
            println!(
                "{}",
                serde_json::to_string_pretty(&serde_json::json!({
                    "version": env!("CARGO_PKG_VERSION"),
                    "agyBinary": agy,
                    "appVault": vault.as_ref().map(|v| &v.app_root),
                    "cliVault": vault.as_ref().map(|v| &v.cli_root),
                }))?
            );
        }
        Commands::Serve {
            bind,
            token,
            agy_bin,
            data_dir,
            public_url,
        } => {
            let data_root = data_dir.unwrap_or_else(|| {
                dirs::home_dir()
                    .unwrap_or_else(|| PathBuf::from("."))
                    .join(".gravity-hub")
            });
            let state_db_path = data_root.join("state.db");
            let token_path = data_root.join("auth.token");
            let auth = AuthConfig::load_or_generate(&token_path, token)?;

            let vault_roots = VaultRoots::discover_default();
            let (adapter, cli_adapter, adapter_rx): (
                Option<Arc<dyn AgentAdapter>>,
                Option<Arc<dyn AgentAdapter>>,
                Option<_>,
            ) = if let Some(bin) = discover_agy_binary(agy_bin.as_deref()) {
                info!("discovered agy binary at {}", bin.display());
                let (tx, rx) = mpsc::channel(512);
                let default_cwd = dirs::home_dir().unwrap_or_else(|| PathBuf::from("."));
                // Primary ACP engine targets ~/.gemini/antigravity so all Antigravity Desktop
                // conversations can be resumed/replied to directly from mobile AND new mobile
                // conversations sync 2-way with Antigravity Desktop.
                let primary: Arc<dyn AgentAdapter> = Arc::new(
                    AntigravityAcpAdapter::new(bin.clone(), default_cwd.clone(), tx.clone())
                        .with_app_data_dir("antigravity"),
                );
                // Lazy fallback engine for legacy ~/.gemini/antigravity-cli conversations.
                let cli_fallback: Arc<dyn AgentAdapter> = Arc::new(
                    AntigravityAcpAdapter::new(bin, default_cwd, tx)
                        .with_app_data_dir("antigravity-cli"),
                );
                (Some(primary), Some(cli_fallback), Some(rx))
            } else {
                warn!("agy binary not found; running in Vault read-only mode");
                (None, None, None)
            };

            let runtime = HubRuntime::start_with_cli_adapter(
                &state_db_path,
                vault_roots,
                adapter,
                cli_adapter,
                adapter_rx,
            )
            .await?;
            let runtime_shutdown = Arc::clone(&runtime);
            let raw_listener = tokio::net::TcpListener::bind(bind).await?;
            let actual_addr = raw_listener.local_addr()?;
            let network = NetworkInfo::from_bind(actual_addr, public_url);
            let listener = NoDelayListener(raw_listener);

            let state = AppState {
                runtime,
                auth: auth.clone(),
                network: network.clone(),
                ios_installer: IosInstallerState::new(data_root.clone()),
            };
            let app = build_router(state);

            let local_origin = if actual_addr.ip().is_unspecified() {
                format!("http://127.0.0.1:{}", actual_addr.port())
            } else {
                format!("http://{actual_addr}")
            };

            println!("============================================================");
            println!("GravityHub v{} ready", env!("CARGO_PKG_VERSION"));
            println!("Local Endpoint   : {local_origin}");
            println!("Local Pair URL   : {local_origin}/#token={}", auth.token());
            if !network.is_loopback_only
                && let Some(ref lan) = network.lan_origin
            {
                println!("LAN Pair URL     : {lan}/#token={}", auth.token());
            }
            if let Some(ref pub_url) = network.public_origin {
                println!("Public Pair URL  : {pub_url}/#token={}", auth.token());
            }
            println!("Token File       : {}", token_path.display());
            println!("============================================================");

            axum::serve(listener, app)
                .with_graceful_shutdown(shutdown_signal())
                .await?;
            runtime_shutdown.shutdown().await;
        }
    }

    Ok(())
}

/// Thin `TcpListener` wrapper that enforces `TCP_NODELAY = true` on every accepted
/// socket so small streamed WebSocket token frames bypass Nagle's 40 ms buffering delay.
struct NoDelayListener(tokio::net::TcpListener);

impl axum::serve::Listener for NoDelayListener {
    type Io = tokio::net::TcpStream;
    type Addr = SocketAddr;

    async fn accept(&mut self) -> (Self::Io, Self::Addr) {
        loop {
            match self.0.accept().await {
                Ok((stream, addr)) => {
                    let _ = stream.set_nodelay(true);
                    return (stream, addr);
                }
                Err(err) => {
                    warn!("tcp accept error: {err}");
                    tokio::time::sleep(std::time::Duration::from_millis(50)).await;
                }
            }
        }
    }

    fn local_addr(&self) -> std::io::Result<Self::Addr> {
        self.0.local_addr()
    }
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
    info!("received shutdown signal, draining GravityHub");
}
