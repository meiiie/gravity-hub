import { useCallback, useRef } from 'react';
import { api } from '../api';
import { prewarmMarkdownBlocks } from '../components/MarkdownView';
import { extractSessionFileChanges, groupTimelineIntoTurns } from '../domain/turn-grouping';
import type { SessionDetail } from '../types';

export interface CachedSessionEntry {
  detail: SessionDetail;
  etag: string | null;
}

const MAX_CACHED_SESSIONS = 12;
const SNAPSHOT_STORAGE_KEY = 'nk_session_snap_v1';
const MAX_STORED_SNAPSHOTS = 2;
const MAX_SNAPSHOT_CHARS = 360_000;

function readInitialSnapshots(): Map<string, CachedSessionEntry> {
  const map = new Map<string, CachedSessionEntry>();
  if (typeof window === 'undefined') return map;
  try {
    const raw = window.sessionStorage.getItem(SNAPSHOT_STORAGE_KEY);
    if (!raw) return map;
    const parsed = JSON.parse(raw) as CachedSessionEntry[];
    if (Array.isArray(parsed)) {
      for (const entry of parsed) {
        if (entry?.detail?.summary?.id && Array.isArray(entry.detail.items)) {
          map.set(entry.detail.summary.id, entry);
        }
      }
    }
  } catch {
    // ignore corrupt/unavailable storage
  }
  return map;
}

function persistRecentSnapshots(cache: Map<string, CachedSessionEntry>) {
  if (typeof window === 'undefined') return;
  try {
    const recent = Array.from(cache.values()).slice(-MAX_STORED_SNAPSHOTS);
    const serialized = JSON.stringify(recent);
    if (serialized.length <= MAX_SNAPSHOT_CHARS) {
      window.sessionStorage.setItem(SNAPSHOT_STORAGE_KEY, serialized);
    } else if (recent.length > 1) {
      const latestOnly = JSON.stringify(recent.slice(-1));
      if (latestOnly.length <= MAX_SNAPSHOT_CHARS) {
        window.sessionStorage.setItem(SNAPSHOT_STORAGE_KEY, latestOnly);
      }
    }
  } catch {
    // ignore quota errors
  }
}

/**
 * Bounded SWR LRU cache with weak-ETag tracking, sessionStorage persistence across
 * mobile reloads, and idle pre-warming of both turn grouping (`WeakMap`) and tail Markdown HTML.
 */
export function useSessionCache() {
  const cacheRef = useRef<Map<string, CachedSessionEntry> | null>(null);
  if (cacheRef.current === null) {
    cacheRef.current = readInitialSnapshots();
  }
  const inFlightRef = useRef<Set<string>>(new Set());

  const getCached = useCallback((sessionId: string): CachedSessionEntry | undefined => {
    return cacheRef.current?.get(sessionId);
  }, []);

  const storeCached = useCallback((detail: SessionDetail, etag?: string | null) => {
    const cache = cacheRef.current!;
    const prev = cache.get(detail.summary.id);
    const nextEtag = etag !== undefined ? etag : (prev?.etag ?? null);
    cache.delete(detail.summary.id);
    cache.set(detail.summary.id, { detail, etag: nextEtag });
    if (cache.size > MAX_CACHED_SESSIONS) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    persistRecentSnapshots(cache);

    const warmSession = () => {
      const grouped = groupTimelineIntoTurns(detail.items);
      extractSessionFileChanges(grouped);
      const tailTexts: string[] = [];
      for (const turn of grouped.slice(-8)) {
        for (const seg of turn.segments) {
          if (seg.kind === 'assistant' && seg.text) {
            tailTexts.push(seg.text);
          }
        }
      }
      prewarmMarkdownBlocks(tailTexts);
    };

    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => number })
      .requestIdleCallback;
    if (ric) ric(warmSession);
    else window.setTimeout(warmSession, 32);
  }, []);

  const prefetchSession = useCallback(
    (sessionId: string, nodeId?: string) => {
      if (inFlightRef.current.has(sessionId) || cacheRef.current?.has(sessionId)) return;
      inFlightRef.current.add(sessionId);
      api
        .getSession(sessionId, null, nodeId)
        .then((res) => {
          if (!res.notModified) {
            storeCached(res.detail, res.etag);
          }
        })
        .catch(() => undefined)
        .finally(() => {
          inFlightRef.current.delete(sessionId);
        });
    },
    [storeCached]
  );

  return { getCached, storeCached, prefetchSession };
}
