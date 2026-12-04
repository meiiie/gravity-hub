use std::collections::HashSet;
use std::sync::Arc;

use axum::Json;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use chrono::Utc;
use futures_util::{SinkExt, StreamExt};
use gravity_protocol::{ClientWsMessage, HubEvent, HubEventPayload};
use serde::Deserialize;
use serde_json::json;
use tracing::{debug, warn};

use crate::AppState;

#[derive(Debug, Deserialize)]
pub(crate) struct WsQuery {
    token: Option<String>,
}

pub(crate) async fn ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<WsQuery>,
) -> Response {
    if !state
        .auth
        .authorize_headers(&headers, query.token.as_deref())
    {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": "unauthorized" })),
        )
            .into_response();
    }
    ws.on_upgrade(move |socket| handle_ws_socket(socket, state))
}

async fn handle_ws_socket(socket: WebSocket, state: AppState) {
    let (mut sink, mut stream) = socket.split();
    let mut rx = state.runtime.subscribe_events();
    let (direct_tx, mut direct_rx) = tokio::sync::mpsc::channel::<Arc<str>>(256);
    let subscribed = Arc::new(tokio::sync::RwLock::new(HashSet::<String>::new()));

    // Writer task forwards pre-serialized `Arc<str>` frames directly (zero per-subscriber
    // JSON serialization) for both broadcast events and direct replay/pong responses, plus
    // a 25 s RFC6455 Ping keepalive so Cloudflare Tunnel and mobile NATs never reap idle WS.
    let sub_reader = Arc::clone(&subscribed);
    let writer = tokio::spawn(async move {
        let mut keepalive = tokio::time::interval(std::time::Duration::from_secs(25));
        keepalive.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        keepalive.tick().await;
        loop {
            tokio::select! {
                _ = keepalive.tick() => {
                    if sink
                        .send(Message::Ping(axum::body::Bytes::default()))
                        .await
                        .is_err()
                    {
                        break;
                    }
                }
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
                            warn!("ws client lagged by {skipped} events; closing so client resyncs cleanly");
                            let _ = sink
                                .send(Message::Close(Some(axum::extract::ws::CloseFrame {
                                    code: 4002,
                                    reason: "lagged_resync".into(),
                                })))
                                .await;
                            break;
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
        dispatch_ws_command(cmd, &state, &subscribed, &direct_tx).await;
    }

    let remaining: Vec<String> = subscribed.write().await.drain().collect();
    for sid in remaining {
        state.runtime.unregister_subscriber(&sid).await;
    }
    writer.abort();
}

async fn dispatch_ws_command(
    cmd: ClientWsMessage,
    state: &AppState,
    subscribed: &tokio::sync::RwLock<HashSet<String>>,
    direct_tx: &tokio::sync::mpsc::Sender<Arc<str>>,
) {
    match cmd {
        ClientWsMessage::Subscribe {
            session_id,
            after_seq,
        } => {
            if subscribed.write().await.insert(session_id.clone()) {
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
            if let Err(err) = state
                .runtime
                .send_or_queue_prompt(&session_id, text, images)
                .await
            {
                send_ws_error(direct_tx, session_id, err.to_string()).await;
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
            {
                send_ws_error(direct_tx, session_id, err.to_string()).await;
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

async fn send_ws_error(
    direct_tx: &tokio::sync::mpsc::Sender<Arc<str>>,
    session_id: String,
    message: String,
) {
    if let Ok(frame) = serde_json::to_string(&HubEvent {
        seq: 0,
        session_id: Some(session_id),
        timestamp: Utc::now().to_rfc3339(),
        payload: HubEventPayload::Error { message },
    }) {
        let _ = direct_tx.send(Arc::<str>::from(frame)).await;
    }
}
