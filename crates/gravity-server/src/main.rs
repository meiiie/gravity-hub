use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;

use clap::{Parser, Subcommand};
use gravity_adapter::{AgentAdapter, AntigravityAcpAdapter, discover_agy_binary};
use gravity_core::HubRuntime;
use gravity_server::{AppState, AuthConfig, build_router};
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
    },
    /// Print the current pairing token path & discovered binaries
    Status {
        #[arg(long, env = "GRAVITY_HUB_AGY_BIN")]
        agy_bin: Option<PathBuf>,
    },
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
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
            let (adapter, adapter_rx): (Option<Arc<dyn AgentAdapter>>, Option<_>) =
                if let Some(bin) = discover_agy_binary(agy_bin.as_deref()) {
                    info!("discovered agy binary at {}", bin.display());
                    let (tx, rx) = mpsc::channel(512);
                    let default_cwd = dirs::home_dir().unwrap_or_else(|| PathBuf::from("."));
                    let adapter: Arc<dyn AgentAdapter> =
                        Arc::new(AntigravityAcpAdapter::new(bin, default_cwd, tx));
                    (Some(adapter), Some(rx))
                } else {
                    warn!("agy binary not found; running in Vault read-only mode");
                    (None, None)
                };

            let runtime =
                HubRuntime::start(&state_db_path, vault_roots, adapter, adapter_rx).await?;
            let state = AppState {
                runtime,
                auth: auth.clone(),
            };
            let app = build_router(state);

            let listener = tokio::net::TcpListener::bind(bind).await?;
            let actual_addr = listener.local_addr()?;

            println!("============================================================");
            println!("GravityHub v{} ready", env!("CARGO_PKG_VERSION"));
            println!("HTTP/WS Endpoint : http://{actual_addr}");
            println!(
                "Pair URL         : http://{actual_addr}/#token={}",
                auth.token()
            );
            println!("Token File       : {}", token_path.display());
            println!("============================================================");

            axum::serve(listener, app)
                .with_graceful_shutdown(shutdown_signal())
                .await?;
        }
    }

    Ok(())
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
    info!("received shutdown signal, draining GravityHub");
}
