'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getSessionsStreamUrl, refreshAdminSessionToken } from '../api';
import {
  parseSessionStreamEvent,
  parseSseChunk,
  SessionStreamDeduplicator,
  shouldTriggerReconnectRefresh,
} from '../session-realtime';
import type { RealtimeConnectionState, SessionStreamEvent } from '../types';

interface UseSessionStreamOptions {
  enabled?: boolean;
  onEventAccepted: (event: SessionStreamEvent) => void;
  onReconnect: () => void;
}

export function useSessionStream({
  enabled = true,
  onEventAccepted,
  onReconnect,
}: UseSessionStreamOptions) {
  const [deduplicator] = useState(() => new SessionStreamDeduplicator());
  const connectionStateRef = useRef<RealtimeConnectionState>('connecting');
  const onEventRef = useRef(onEventAccepted);
  const onReconnectRef = useRef(onReconnect);

  useEffect(() => {
    onEventRef.current = onEventAccepted;
    onReconnectRef.current = onReconnect;
  }, [onEventAccepted, onReconnect]);

  const [connectionState, setConnectionState] = useState<RealtimeConnectionState>('connecting');
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [staleWarning, setStaleWarning] = useState<string | null>(null);

  const updateConnectionState = useCallback((next: RealtimeConnectionState) => {
    const prev = connectionStateRef.current;
    connectionStateRef.current = next;
    setConnectionState(next);
    if (next === 'reconnecting' || next === 'error') {
      setStaleWarning('Realtime stream disconnected — showing last known server snapshot');
    } else if (next === 'live') {
      setStaleWarning(null);
    }
    return prev;
  }, []);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined;

    let cancelled = false;
    let activeAbort: AbortController | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connect = async () => {
      if (cancelled) return;
      const token = localStorage.getItem('admin_token');
      if (!token) {
        updateConnectionState('error');
        return;
      }

      activeAbort = new AbortController();
      const streamUrl = getSessionsStreamUrl();

      try {
        let authToken: string | null = token;
        let response = await fetch(streamUrl, {
          method: 'GET',
          headers: {
            Accept: 'text/event-stream',
            Authorization: `Bearer ${authToken}`,
          },
          signal: activeAbort.signal,
        });

        if (response.status === 401) {
          authToken = await refreshAdminSessionToken().catch(() => null);
          if (!authToken || cancelled) {
            updateConnectionState('error');
            return;
          }
          response = await fetch(streamUrl, {
            method: 'GET',
            headers: {
              Accept: 'text/event-stream',
              Authorization: `Bearer ${authToken}`,
            },
            signal: activeAbort.signal,
          });
        }

        if (!response.ok || !response.body) {
          throw new Error(`SSE stream HTTP ${response.status}`);
        }

        attempt = 0;
        const previous = updateConnectionState('live');
        if (shouldTriggerReconnectRefresh(previous, 'live')) {
          onReconnectRef.current();
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parsedChunk = parseSseChunk(buffer);
          buffer = parsedChunk.remainder;

          for (const frame of parsedChunk.frames) {
            if (frame.event === 'connected') {
              const prevBeforeConnected = updateConnectionState('live');
              if (shouldTriggerReconnectRefresh(prevBeforeConnected, 'live')) {
                onReconnectRef.current();
              }
              continue;
            }
            if (frame.event === 'heartbeat') continue;

            const event = parseSessionStreamEvent(frame);
            if (!event || !deduplicator.acceptEvent(event)) continue;
            setLastUpdatedAt(event.updatedAt);
            onEventRef.current(event);
          }
        }

        if (!cancelled) {
          throw new Error('Realtime stream closed');
        }
      } catch (_err) {
        if (cancelled) return;
        updateConnectionState('reconnecting');
        attempt += 1;
        const delayMs = Math.min(1000 * 2 ** Math.min(attempt - 1, 3), 8000);
        reconnectTimer = setTimeout(() => {
          void connect();
        }, delayMs);
      }
    };

    void connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      activeAbort?.abort();
    };
  }, [enabled, updateConnectionState]);

  return {
    deduplicator,
    connectionState,
    lastUpdatedAt,
    setLastUpdatedAt,
    staleWarning,
  };
}
