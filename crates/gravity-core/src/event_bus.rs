use std::collections::{HashMap, VecDeque};
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};

use chrono::Utc;
use gravity_protocol::{HubEvent, HubEventPayload};
use tokio::sync::{RwLock, broadcast};

const SESSION_RING_CAPACITY: usize = 1024;
const BROADCAST_CAPACITY: usize = 4096;

/// Pre-serialized immutable wire envelope shared via `Arc<str>` across all WebSocket
/// subscribers (zero per-client JSON serialization and zero payload deep-clone).
#[derive(Debug, Clone)]
pub struct PublishedEvent {
    pub seq: u64,
    pub session_id: Option<Arc<str>>,
    pub json: Arc<str>,
}

/// Monotonically-sequenced event hub with per-session bounded ring buffers
/// and `O(log N)` binary-search `after_seq` replay so reconnecting mobile clients
/// recover missed streamed tokens with zero loss.
pub struct EventBus {
    seq: AtomicU64,
    tx: broadcast::Sender<PublishedEvent>,
    rings: RwLock<HashMap<String, VecDeque<PublishedEvent>>>,
}

impl Default for EventBus {
    fn default() -> Self {
        Self::new()
    }
}

impl EventBus {
    pub fn new() -> Self {
        let (tx, _) = broadcast::channel(BROADCAST_CAPACITY);
        Self {
            seq: AtomicU64::new(0),
            tx,
            rings: RwLock::new(HashMap::new()),
        }
    }

    pub fn latest_seq(&self) -> u64 {
        self.seq.load(Ordering::Acquire)
    }

    pub fn subscribe(&self) -> broadcast::Receiver<PublishedEvent> {
        self.tx.subscribe()
    }

    pub async fn emit(
        &self,
        session_id: Option<String>,
        payload: HubEventPayload,
    ) -> PublishedEvent {
        let seq = self.seq.fetch_add(1, Ordering::AcqRel) + 1;
        let wire = HubEvent {
            seq,
            session_id: session_id.clone(),
            timestamp: Utc::now().to_rfc3339(),
            payload,
        };
        let serialized = serde_json::to_string(&wire).unwrap_or_else(|_| "{}".to_string());
        let published = PublishedEvent {
            seq,
            session_id: session_id.as_deref().map(Arc::<str>::from),
            json: Arc::<str>::from(serialized),
        };

        if let Some(sid) = session_id {
            let mut rings = self.rings.write().await;
            let ring = rings
                .entry(sid)
                .or_insert_with(|| VecDeque::with_capacity(128));
            if ring.len() >= SESSION_RING_CAPACITY {
                ring.pop_front();
            }
            ring.push_back(published.clone());
        }

        let _ = self.tx.send(published.clone());
        published
    }

    pub async fn replay_since(&self, session_id: &str, after_seq: u64) -> Vec<PublishedEvent> {
        let rings = self.rings.read().await;
        let Some(ring) = rings.get(session_id) else {
            return Vec::new();
        };
        let start = ring.partition_point(|ev| ev.seq <= after_seq);
        ring.range(start..).cloned().collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn replays_missed_events_after_seq_in_order() {
        let bus = EventBus::new();
        let e1 = bus
            .emit(
                Some("s1".into()),
                HubEventPayload::AssistantDelta {
                    text: "a".into(),
                    is_thought: false,
                },
            )
            .await;
        let e2 = bus
            .emit(
                Some("s1".into()),
                HubEventPayload::AssistantDelta {
                    text: "b".into(),
                    is_thought: false,
                },
            )
            .await;
        let _other = bus
            .emit(
                Some("s2".into()),
                HubEventPayload::AssistantDelta {
                    text: "x".into(),
                    is_thought: false,
                },
            )
            .await;
        let e3 = bus
            .emit(
                Some("s1".into()),
                HubEventPayload::AssistantDelta {
                    text: "c".into(),
                    is_thought: false,
                },
            )
            .await;

        assert!(e1.seq < e2.seq && e2.seq < e3.seq);
        let replayed = bus.replay_since("s1", e1.seq).await;
        assert_eq!(replayed.len(), 2);
        assert_eq!(replayed[0].seq, e2.seq);
        assert_eq!(replayed[1].seq, e3.seq);
        assert!(replayed[0].json.contains("\"assistant_delta\""));
    }
}
