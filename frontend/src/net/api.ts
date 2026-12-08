/**
 * Backend client. Every call is best-effort: short timeouts, no retries on the hot path, and the
 * game is fully playable offline (portal builds ship without a backend at all).
 */
import type { Mode } from '../game/types';
import type { ShiftReport } from '../game/report';

const DEFAULT_BASE = '/api/v1';
export const API_BASE: string | null = (() => {
  const configured = import.meta.env.VITE_API_BASE as string | undefined;
  if (configured) return configured.replace(/\/$/, '');
  return __PORTAL__ ? null : DEFAULT_BASE;
})();

/** The public website. Portal builds run on the portal's own CDN (e.g. *.itch.zone), so their
 *  share and challenge links must point here instead of at location.origin. */
export const PUBLIC_SITE = 'https://queue-zero-bcxq.onrender.com';

export const SITE_URL: string =
  (import.meta.env.VITE_SITE_URL as string | undefined) ??
  (__PORTAL__ ? PUBLIC_SITE : typeof location !== 'undefined' ? location.origin : PUBLIC_SITE);

export interface RunTicket {
  run_id: string;
  seed: number;
  token: string;
  daily: number | null;
}

export interface FinishResult {
  accepted: boolean;
  rank: number | null;
  total: number;
  percentile: number | null;
  share_id: string | null;
  flags: string[];
}

export interface LeaderboardEntry {
  rank: number;
  name: string;
  score: number;
  player: string;
}

export interface Leaderboard {
  board: string;
  total: number;
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}

export interface LiveStats {
  moderated: number;
  online: number;
}

async function request<T>(path: string, init: RequestInit & { timeout?: number } = {}): Promise<T> {
  if (!API_BASE) throw new Error('offline build');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeout ?? 4000);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Free-tier hosts sleep when idle. The title screen pings the API as soon as it renders so the
 * server is warm by the time the player picks a mode.
 */
export function wake(): void {
  if (!API_BASE) return;
  const origin = /^https?:\/\//.test(API_BASE) ? new URL(API_BASE).origin : '';
  void fetch(`${origin}/healthz`, { mode: 'no-cors', cache: 'no-store' }).catch(() => undefined);
}

export function startRun(mode: Mode, playerId: string, name: string, timeout = 2500): Promise<RunTicket> {
  return request<RunTicket>('/runs', {
    method: 'POST',
    body: JSON.stringify({ mode, player_id: playerId, name, client_version: __APP_VERSION__ }),
    timeout,
  });
}

export function finishRun(ticket: { runId: string; token: string }, playerId: string, name: string, report: ShiftReport): Promise<FinishResult> {
  return request<FinishResult>(`/runs/${encodeURIComponent(ticket.runId)}/finish`, {
    method: 'POST',
    headers: { 'Idempotency-Key': `finish-${ticket.runId}` },
    body: JSON.stringify({
      token: ticket.token,
      player_id: playerId,
      name,
      report: {
        mode: report.mode,
        result: report.result,
        seconds: Math.round(report.seconds * 100) / 100,
        cleared: report.cleared,
        caught: report.caught,
        escaped: report.escaped,
        accuracy: Math.round(report.accuracy * 10000) / 10000,
        decisions: report.decisions,
        mistakes: report.mistakes,
        peak_rate: Math.round(report.peakRate * 10) / 10,
        ending: report.ending,
        restores: report.restores,
        blocks: report.blocks,
        best_streak: report.bestStreak,
        splits: report.splits.map((s) => Math.round(s * 10) / 10),
      },
    }),
    timeout: 6000,
  });
}

export function leaderboard(board: string, playerId: string | null, limit = 10): Promise<Leaderboard> {
  const q = new URLSearchParams({ limit: String(limit) });
  if (playerId) q.set('player', playerId);
  return request<Leaderboard>(`/leaderboard/${encodeURIComponent(board)}?${q.toString()}`, { timeout: 3000 });
}

export function liveStats(): Promise<LiveStats> {
  return request<LiveStats>('/stats/live', { timeout: 3000 });
}

export function shareCardUrl(shareId: string): string | null {
  return API_BASE ? `${API_BASE}/share/${encodeURIComponent(shareId)}.png` : null;
}

/** Share pages (with og:image tags) are rendered by the API; on split deployments that is a different origin. */
export function sharePageUrl(shareId: string): string {
  const apiOrigin = API_BASE && /^https?:\/\//.test(API_BASE) ? new URL(API_BASE).origin : null;
  return `${(apiOrigin ?? SITE_URL).replace(/\/$/, '')}/s/${encodeURIComponent(shareId)}`;
}

/** Daily Shift number: shared by client and server (days since 2026-01-01 UTC, 1-based). */
export function dailyNumber(date = new Date()): number {
  const epoch = Date.UTC(2026, 0, 1);
  const today = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.floor((today - epoch) / 86_400_000) + 1;
}

export function boardFor(mode: Mode, daily: number | null): string {
  if (mode === 'daily' && daily !== null) return `daily-${daily}`;
  return mode;
}
