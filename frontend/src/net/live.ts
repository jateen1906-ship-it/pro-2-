/**
 * Live counters for the title screen ("4,182,331,009 posts moderated worldwide · 1,204 on shift").
 * WebSocket with capped exponential backoff + jitter, falling back to slow REST polling.
 */
import { API_BASE, liveStats, type LiveStats } from './api';

type Handler = (stats: LiveStats) => void;

export function connectLive(onStats: Handler): () => void {
  if (!API_BASE) return () => undefined;
  let ws: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const poll = async () => {
    try {
      onStats(await liveStats());
    } catch {
      /* offline */
    }
    if (!closed && (!ws || ws.readyState !== WebSocket.OPEN)) pollTimer = setTimeout(poll, 20_000);
  };

  const open = () => {
    if (closed) return;
    try {
      const base = API_BASE!.startsWith('http') ? API_BASE! : `${location.origin}${API_BASE}`;
      ws = new WebSocket(`${base.replace(/^http/, 'ws')}/live`);
    } catch {
      void poll();
      return;
    }
    ws.onopen = () => {
      attempt = 0;
    };
    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(String(event.data)) as Partial<LiveStats> & { type?: string };
        if (typeof data.moderated === 'number' && typeof data.online === 'number') onStats({ moderated: data.moderated, online: data.online });
      } catch {
        /* ignore malformed frames */
      }
    };
    ws.onclose = (event) => {
      if (closed) return;
      if (event.code === 1013) {
        // Server is shedding WebSocket load: stay on cached REST polling, no reconnect storm.
        ws = null;
        if (!pollTimer) pollTimer = setTimeout(poll, 20_000);
        return;
      }
      attempt++;
      const delay = Math.min(30_000, 1000 * 2 ** attempt) * (0.5 + Math.random() * 0.5);
      retryTimer = setTimeout(open, delay);
      if (attempt === 2) void poll();
    };
  };

  void poll();
  open();

  return () => {
    closed = true;
    if (pollTimer) clearTimeout(pollTimer);
    if (retryTimer) clearTimeout(retryTimer);
    ws?.close();
  };
}
