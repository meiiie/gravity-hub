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

/**
 * Bounded SWR LRU cache with weak-ETag tracking and idle pre-warming of both turn
 * grouping (`WeakMap`) and tail Markdown HTML so switching sessions paints in ~1 frame.
 */
export function useSessionCache() {
  const cacheRef = useRef<Map<string, CachedSessionEntry>>(new Map());
  const inFlightRef = useRef<Set<string>>(new Set());

  const getCached = useCallback((sessionId: string): CachedSessionEntry | undefined => {
    return cacheRef.current.get(sessionId);
  }, []);

  const storeCached = useCallback((detail: SessionDetail, etag?: string | null) => {
    const cache = cacheRef.current;
    const prev = cache.get(detail.summary.id);
    const nextEtag = etag !== undefined ? etag : (prev?.etag ?? null);
    cache.delete(detail.summary.id);
    cache.set(detail.summary.id, { detail, etag: nextEtag });
    if (cache.size > MAX_CACHED_SESSIONS) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }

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
      if (inFlightRef.current.has(sessionId) || cacheRef.current.has(sessionId)) return;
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
