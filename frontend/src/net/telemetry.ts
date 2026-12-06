/**
 * Privacy-friendly gameplay analytics: anonymous id, no personal data, batched, flushed with
 * sendBeacon on page hide. Disabled entirely when the browser sends Do-Not-Track or Global Privacy Control.
 */
import { API_BASE } from './api';

interface TelemetryEvent {
  name: string;
  ts: number;
  props?: Record<string, string | number | boolean | null>;
}

const queue: TelemetryEvent[] = [];
const sessionId = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now());
let playerId: string | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

function optedOut(): boolean {
  if (typeof navigator === 'undefined') return true;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.doNotTrack === '1' || nav.globalPrivacyControl === true;
}

export function initTelemetry(id: string): void {
  playerId = id;
  if (!API_BASE || optedOut() || timer) return;
  timer = setInterval(() => flush(false), 15_000);
  const onHide = () => {
    if (document.visibilityState === 'hidden') flush(true);
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', () => flush(true));
}

export function track(name: string, props?: TelemetryEvent['props']): void {
  if (!API_BASE || optedOut()) return;
  queue.push({ name, ts: Date.now(), props });
  if (queue.length > 200) queue.splice(0, queue.length - 200);
  if (queue.length >= 25) flush(false);
}

function flush(beacon: boolean): void {
  if (!API_BASE || queue.length === 0) return;
  const events = queue.splice(0, queue.length);
  const body = JSON.stringify({ session_id: sessionId, player_id: playerId, events });
  const url = `${API_BASE}/telemetry`;
  if (beacon && typeof navigator.sendBeacon === 'function') {
    navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }));
    return;
  }
  fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {
    /* analytics are best-effort */
  });
}
