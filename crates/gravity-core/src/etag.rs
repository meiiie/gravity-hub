use gravity_protocol::{ApprovalRequest, RunStatus, SessionSummary, TimelineItem};

use crate::LiveSessionState;

/// Computes a deterministic weak `ETag` (`W/"<fnv1a64>"`) directly from in-memory references
/// without cloning `Vec<TimelineItem>` or serializing JSON, making `304 Not Modified` checks
/// zero-allocation and sub-millisecond even on 4,000-item sessions.
pub(crate) fn compute_live_session_etag(
    summary: &SessionSummary,
    state: Option<&LiveSessionState>,
    pending_approvals: &[&ApprovalRequest],
    default_mode: &str,
) -> String {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    let mut mix = |bytes: &[u8]| {
        for &b in bytes {
            h ^= u64::from(b);
            h = h.wrapping_mul(0x0100_0000_01b3);
        }
        h ^= 0xff;
        h = h.wrapping_mul(0x0100_0000_01b3);
    };

    mix(summary.id.as_bytes());
    mix(summary.title.as_bytes());
    mix(summary.updated_at.as_bytes());
    mix(&[match summary.status {
        RunStatus::Idle => 0,
        RunStatus::Running => 1,
        RunStatus::NeedsApproval => 2,
        RunStatus::Cancelling => 3,
        RunStatus::Error => 4,
    }]);
    mix(&[u8::from(summary.has_background_tasks)]);
    mix(&(summary.background_tasks.len() as u64).to_le_bytes());
    for bg in &summary.background_tasks {
        mix(bg.id.as_bytes());
        mix(bg.label.as_bytes());
        if let Some(ref exp) = bg.expires_at {
            mix(exp.as_bytes());
        }
        if let Some(ref agent) = bg.agent_name {
            mix(agent.as_bytes());
        }
        if let Some(ref detail) = bg.detail {
            mix(detail.as_bytes());
        }
    }
    mix(&summary.context_used.unwrap_or(0).to_le_bytes());

    if let Some(st) = state {
        let (total_len, last_item) = combined_items_tip(&st.cached_disk_items, &st.live_items);
        mix(&(total_len as u64).to_le_bytes());
        if let Some(last) = last_item {
            mix(&last.step_index.to_le_bytes());
            mix(last.id.as_bytes());
        }
        let eff_mode = st.custom_mode.as_deref().unwrap_or(default_mode);
        mix(eff_mode.as_bytes());
        mix(&(st.config_options.len() as u64).to_le_bytes());
        for opt in &st.config_options {
            mix(opt.id.as_bytes());
            mix(opt.current_value.as_bytes());
        }
        if let Some(ref cm) = st.cached_model {
            mix(cm.as_bytes());
        }
        mix(&[
            u8::from(st.user_set_model),
            u8::from(st.user_set_thought_level),
        ]);
        mix(&(st.queued_messages.len() as u64).to_le_bytes());
        for q in &st.queued_messages {
            mix(q.id.as_bytes());
            mix(q.display_text.as_bytes());
            mix(&(q.images.len() as u64).to_le_bytes());
        }
    } else {
        mix(&0u64.to_le_bytes());
        mix(default_mode.as_bytes());
    }

    mix(&(pending_approvals.len() as u64).to_le_bytes());
    for ap in pending_approvals {
        mix(ap.request_id.as_bytes());
    }

    format!("W/\"{h:016x}\"")
}

fn combined_items_tip<'a>(
    disk: &'a [TimelineItem],
    live: &'a [TimelineItem],
) -> (usize, Option<&'a TimelineItem>) {
    if disk.is_empty() {
        return (live.len(), live.last());
    }
    if live.is_empty() {
        return (disk.len(), disk.last());
    }
    let disk_max = disk.last().map_or(0, |i| i.step_index);
    let mut extra = 0usize;
    let mut last_live: Option<&'a TimelineItem> = None;
    for item in live {
        if item.step_index > disk_max {
            extra += 1;
            last_live = Some(item);
        }
    }
    (disk.len() + extra, last_live.or_else(|| disk.last()))
}

#[cfg(test)]
mod tests {
    use gravity_protocol::{ProviderKind, SessionOrigin, TimelineItemKind};

    use super::*;

    fn sample_summary(status: RunStatus) -> SessionSummary {
        SessionSummary {
            id: "sess-1".into(),
            provider: ProviderKind::Antigravity,
            origin: SessionOrigin::AntigravityApp,
            title: "Test".into(),
            preview: String::new(),
            project_path: None,
            project_key: "k".into(),
            project_name: "proj".into(),
            status,
            step_count: 1,
            updated_at: "2026-11-26T00:00:00Z".into(),
            model: None,
            mode: None,
            thought_level: None,
            context_used: Some(100),
            context_limit: Some(1000),
            resumable: true,
            is_live_attached: false,
            has_background_tasks: false,
            background_tasks: Vec::new(),
            account_id: None,
            account_label: None,
            worktree_path: None,
            worktree_branch: None,
            parent_session_id: None,
            role_label: None,
            is_butler: false,
        }
    }

    #[test]
    fn etag_changes_when_status_or_items_change_and_stays_stable_otherwise() {
        let s1 = sample_summary(RunStatus::Idle);
        let mut st = LiveSessionState::default();
        let e1 = compute_live_session_etag(&s1, Some(&st), &[], "turbo");
        let e1_again = compute_live_session_etag(&s1, Some(&st), &[], "turbo");
        assert_eq!(e1, e1_again);
        assert!(e1.starts_with("W/\""));

        let s2 = sample_summary(RunStatus::Running);
        let e2 = compute_live_session_etag(&s2, Some(&st), &[], "turbo");
        assert_ne!(e1, e2);

        st.cached_disk_items.push(TimelineItem {
            id: "item-1".into(),
            step_index: 1,
            timestamp: "2026-11-26T00:00:01Z".into(),
            payload: TimelineItemKind::AssistantMessage {
                text: "hi".into(),
                model: None,
                usage: None,
            },
        });
        let e3 = compute_live_session_etag(&s1, Some(&st), &[], "turbo");
        assert_ne!(e1, e3);
    }

    #[test]
    fn etag_changes_when_queued_messages_change() {
        let s1 = sample_summary(RunStatus::Running);
        let mut st = LiveSessionState::default();
        let e0 = compute_live_session_etag(&s1, Some(&st), &[], "turbo");

        st.queued_messages.push_back(crate::QueuedPromptEntry {
            id: "q-1".into(),
            adapter_text: "step one".into(),
            display_text: "step one".into(),
            images: Vec::new(),
            created_at: "2026-12-04T00:00:00Z".into(),
        });
        let e1 = compute_live_session_etag(&s1, Some(&st), &[], "turbo");
        assert_ne!(e0, e1);

        st.queued_messages[0].display_text = "step one edited".into();
        let e2 = compute_live_session_etag(&s1, Some(&st), &[], "turbo");
        assert_ne!(e1, e2);

        st.queued_messages.clear();
        let e3 = compute_live_session_etag(&s1, Some(&st), &[], "turbo");
        assert_eq!(e0, e3);
    }
}
