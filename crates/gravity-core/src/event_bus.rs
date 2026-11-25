use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicU64, Ordering};

use chrono::Utc;
use gravity_protocol::{HubEvent, HubEventPayload};
use tokio::sync::{RwLock, broadcast};

const SESSION_RING_CAPACITY: usize = 1024;
const BROADCAST_CAPACITY: usize = 2048;

/// Monotonically-sequenced event hub with per-session bounded ring buffers
/// so reconnecting mobile clients catch up missed events with zero token loss.
pub struct EventBus {
    seq: AtomicU64,
    tx: broadcast::Sender<HubEvent>,
    rings: RwLock<HashMap<String, VecDeque<HubEvent>>>,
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

    pub fn subscribe(&self) -> broadcast::Receiver<HubEvent> {
        self.tx.subscribe()
    }

    pub async fn emit(&self, session_id: Option<String>, payload: HubEventPayload) -> HubEvent {
        let seq = self.seq.fetch_add(1, Ordering::AcqRel) + 1;
        let event = HubEvent {
            seq,
            session_id: session_id.clone(),
            timestamp: Utc::now().to_rfc3339(),
            payload,
        };

        if let Some(ref sid) = session_id {
            let mut rings = self.rings.write().await;
            let ring = rings
                .entry(sid.clone())
                .or_insert_with(|| VecDeque::with_capacity(128));
            if ring.len() >= SESSION_RING_CAPACITY {
                ring.pop_front();
            }
            ring.push_back(event.clone());
        }

        let _ = self.tx.send(event.clone());
        event
    }

    pub async fn replay_since(&self, session_id: &str, after_seq: u64) -> Vec<HubEvent> {
        let rings = self.rings.read().await;
        let Some(ring) = rings.get(session_id) else {
            return Vec::new();
        };
        ring.iter()
            .filter(|ev| ev.seq > after_seq)
            .cloned()
            .collect()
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
    }
}
