/**
 * Growth loops that need no account: challenge links ("night_mod cleared Daily #341 in 31:40 — beat
 * it") and the daily streak. Pure functions so they are unit-tested and shared by UI and session.
 */
import type { ShiftReport } from './report';
import type { Mode } from './types';

const MODES: readonly Mode[] = ['story', 'daily', 'speedrun', 'endless', 'quick'];

export interface Challenge {
  name: string;
  mode: Mode;
  daily: number | null;
  /** Clear time in seconds (cleared runs). */
  seconds: number | null;
  /** Posts cleared (endless runs). */
  cleared: number | null;
}

export interface Streak {
  count: number;
  /** Last Daily Shift number that counted towards the streak. */
  lastDaily: number;
}

const int = (v: string | null): number | null => {
  if (v === null || !/^\d{1,9}$/.test(v)) return null;
  return Number(v);
};

/** Reads ?vs=&m=&d=&t=&c= from a share link; anything malformed yields null. */
export function parseChallenge(search: string): Challenge | null {
  const q = new URLSearchParams(search);
  const rawName = q.get('vs');
  const mode = q.get('m') as Mode | null;
  if (!rawName || !mode || !MODES.includes(mode)) return null;
  const name = rawName.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16);
  if (name.length < 3) return null;
  const seconds = int(q.get('t'));
  const cleared = int(q.get('c'));
  if (seconds === null && cleared === null) return null;
  return { name, mode, daily: mode === 'daily' ? int(q.get('d')) : null, seconds, cleared };
}

/** The link a player shares: lands on the title screen with the challenge pre-filled. */
export function challengeUrl(site: string, r: ShiftReport, name: string): string {
  const q = new URLSearchParams({ vs: name, m: r.mode });
  if (r.daily !== null) q.set('d', String(r.daily));
  if (r.result === 'cleared') q.set('t', String(Math.round(r.seconds)));
  else if (r.result === 'endless') q.set('c', String(r.cleared));
  else return site.replace(/\/$/, '') + '/';
  return `${site.replace(/\/$/, '')}/?${q.toString()}`;
}

export interface Verdict {
  won: boolean;
  /** Seconds (timed modes) or posts (endless) between the two results. */
  margin: number;
  unit: 'seconds' | 'posts';
}

export function judge(c: Challenge, r: ShiftReport): Verdict | null {
  if (c.mode !== r.mode) return null;
  if (r.mode === 'endless') {
    if (c.cleared === null) return null;
    return { won: r.cleared > c.cleared, margin: Math.abs(r.cleared - c.cleared), unit: 'posts' };
  }
  if (c.seconds === null) return null;
  if (r.result !== 'cleared') return { won: false, margin: 0, unit: 'seconds' };
  return { won: r.seconds < c.seconds, margin: Math.abs(c.seconds - r.seconds), unit: 'seconds' };
}

/** A daily counts once per day; missing a day resets the streak to 1. */
export function nextStreak(prev: Streak | undefined, daily: number): Streak {
  if (!prev || prev.lastDaily <= 0) return { count: 1, lastDaily: daily };
  if (daily === prev.lastDaily) return prev;
  if (daily === prev.lastDaily + 1) return { count: prev.count + 1, lastDaily: daily };
  return { count: 1, lastDaily: daily };
}

/** The streak as it stands today: still alive if the last daily was today or yesterday. */
export function liveStreak(s: Streak | undefined, today: number): number {
  if (!s) return 0;
  return today - s.lastDaily <= 1 ? s.count : 0;
}
