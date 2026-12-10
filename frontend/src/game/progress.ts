/**
 * Long-term progression (v2.0 "The Long Night"): Daily Directives, Clearance Level and console
 * skins. Everything here is cosmetic or bragging rights: nothing changes the in-run economy, so
 * leaderboards stay fair. Pure functions, unit-tested, shared by the session and the UI.
 */
import { hashString, Rng } from './rng';
import type { Mode, Tell } from './types';

// ── Per-run tally ────────────────────────────────────────────────────────────
/** What a single shift contributes to directives. Built live from engine events and the state. */
export interface RunTally {
  mode: Mode;
  /** Set when the shift is over. */
  result: 'cleared' | 'breach' | 'endless' | null;
  caught: number;
  escaped: number;
  bestStreak: number;
  act: number;
  decisions: number;
  falsePositives: number;
  signalCatches: number;
  trapCatches: number;
  tells: Tell[];
  /** Specimens filed for the first time during this shift. */
  newSpecimens: number;
}

export function emptyTally(mode: Mode): RunTally {
  return { mode, result: null, caught: 0, escaped: 0, bestStreak: 0, act: 1, decisions: 0, falsePositives: 0, signalCatches: 0, trapCatches: 0, tells: [], newSpecimens: 0 };
}

// ── Directives ───────────────────────────────────────────────────────────────
export interface DirectiveDef {
  id: string;
  text: string;
  target: number;
  /** 'sum' accumulates across today's shifts; 'best' keeps the best single shift. */
  agg: 'sum' | 'best';
  xp: number;
  value: (t: RunTally) => number;
}

const TELL_WORDS: Partial<Record<Tell, string>> = {
  'future-time': 'a post from the future',
  'joined-future': 'an account that joined tomorrow',
  'impossible-stats': 'impossible engagement numbers',
  eyes: 'eyes for an avatar',
  'shifting-text': 'text that rewrites itself',
  'knows-you': 'a post that knows you',
  repetition: 'a looping post',
  mirror: 'a post that mentions your last verdict',
  'wrong-name': 'a name that doesn’t match its handle',
};

const tellDirective = (tell: Tell, xp: number): DirectiveDef => ({
  id: `tell:${tell}`,
  text: `Catch a mimic with ${TELL_WORDS[tell] ?? tell}`,
  target: 1,
  agg: 'sum',
  xp,
  value: (t) => (t.tells.includes(tell) ? 1 : 0),
});

export const DIRECTIVES: readonly DirectiveDef[] = [
  { id: 'catch-15', text: 'Quarantine 15 mimics today', target: 15, agg: 'sum', xp: 60, value: (t) => t.caught },
  { id: 'catch-40', text: 'Quarantine 40 mimics today', target: 40, agg: 'sum', xp: 110, value: (t) => t.caught },
  { id: 'streak-25', text: 'Reach a 25-decision streak', target: 25, agg: 'best', xp: 70, value: (t) => t.bestStreak },
  { id: 'streak-60', text: 'Reach a 60-decision streak', target: 60, agg: 'best', xp: 120, value: (t) => t.bestStreak },
  { id: 'act-2', text: 'Reach Act II in any shift', target: 2, agg: 'best', xp: 50, value: (t) => t.act },
  { id: 'act-3', text: 'Survive into Act III', target: 3, agg: 'best', xp: 100, value: (t) => t.act },
  { id: 'clear-any', text: 'Clear a shift to queue zero', target: 1, agg: 'sum', xp: 120, value: (t) => (t.result === 'cleared' ? 1 : 0) },
  { id: 'clear-daily', text: 'Clear today’s Daily Shift', target: 1, agg: 'sum', xp: 140, value: (t) => (t.mode === 'daily' && t.result === 'cleared' ? 1 : 0) },
  { id: 'signals-10', text: 'Catch 10 mimics in the live stream', target: 10, agg: 'sum', xp: 70, value: (t) => t.signalCatches },
  { id: 'clean-80', text: 'Make 80 decisions in one shift without quarantining a human', target: 80, agg: 'best', xp: 90, value: (t) => (t.falsePositives === 0 ? t.decisions : 0) },
  { id: 'escape-0', text: 'Catch 10 mimics in one shift and let none escape', target: 10, agg: 'best', xp: 100, value: (t) => (t.escaped === 0 ? t.caught : 0) },
  { id: 'file-2', text: 'File 2 new specimens in the Dossier', target: 2, agg: 'sum', xp: 80, value: (t) => t.newSpecimens },
  { id: 'shifts-2', text: 'Work 2 shifts today', target: 2, agg: 'sum', xp: 50, value: (t) => (t.result !== null ? 1 : 0) },
  tellDirective('future-time', 50),
  tellDirective('joined-future', 50),
  tellDirective('wrong-name', 60),
  tellDirective('shifting-text', 60),
  tellDirective('knows-you', 60),
  tellDirective('mirror', 70),
];

const byId = new Map(DIRECTIVES.map((d) => [d.id, d]));
export const directiveById = (id: string): DirectiveDef | undefined => byId.get(id);

/** Bonus for finishing all three of the day's directives. */
export const ALL_DONE_XP = 100;

/** Today's three directives: the same for every player (seeded by the Daily number). */
export function directivesFor(day: number): DirectiveDef[] {
  const rng = new Rng(hashString(`directives:${day}`));
  // One easy-ish volume goal, one skill goal, one wildcard, never two of the same family.
  const picked: DirectiveDef[] = [];
  const family = (d: DirectiveDef) => d.id.split(/[-:]/)[0];
  let guard = 0;
  while (picked.length < 3 && guard++ < 100) {
    const d = rng.pick(DIRECTIVES);
    if (picked.some((p) => family(p) === family(d))) continue;
    picked.push(d);
  }
  return picked;
}

export interface DayProgress {
  day: number;
  progress: number[];
  done: boolean[];
  /** The all-three bonus has been paid. */
  bonus: boolean;
}

export function freshDay(day: number): DayProgress {
  return { day, progress: [0, 0, 0], done: [false, false, false], bonus: false };
}

/** Today's progress, resetting stale days. */
export function currentDay(p: DayProgress | null | undefined, day: number): DayProgress {
  return p && p.day === day && p.progress.length === 3 && p.done.length === 3 ? p : freshDay(day);
}

/** Progress if this tally were committed now; used live for the HUD and at the end of a shift. */
export function preview(p: DayProgress, defs: readonly DirectiveDef[], tally: RunTally): number[] {
  return defs.map((d, i) => {
    const prev = p.progress[i] ?? 0;
    const v = d.value(tally);
    return Math.min(d.target, d.agg === 'sum' ? prev + v : Math.max(prev, v));
  });
}

export interface Settlement {
  day: DayProgress;
  /** Indices of directives completed by this tally. */
  completed: number[];
  xp: number;
  bonus: boolean;
}

/** Commit a finished shift's tally into today's progress. */
export function settle(p: DayProgress, defs: readonly DirectiveDef[], tally: RunTally): Settlement {
  const progress = preview(p, defs, tally);
  const done = defs.map((d, i) => p.done[i] === true || (progress[i] ?? 0) >= d.target);
  const completed = done.flatMap((now, i) => (now && !p.done[i] ? [i] : []));
  let xp = completed.reduce((sum, i) => sum + (defs[i]?.xp ?? 0), 0);
  const bonus = !p.bonus && done.every(Boolean);
  if (bonus) xp += ALL_DONE_XP;
  return { day: { day: p.day, progress, done, bonus: p.bonus || bonus }, completed, xp, bonus };
}

// ── Clearance level ──────────────────────────────────────────────────────────
export const TITLES = [
  'Probationary Moderator',
  'Night Moderator',
  'Senior Moderator',
  'Pattern Reader',
  'Quarantine Officer',
  'Mimic Hunter',
  'Archivist',
  'Warden of the Queue',
  'Night Supervisor',
  'Overseer',
  'The Last Moderator',
] as const;

/** Total XP needed to reach `level` (level 1 = 0 XP). Grows gently: about two shifts a level early on. */
export function xpForLevel(level: number): number {
  const n = Math.max(0, level - 1);
  return 150 * n + 35 * n * n;
}

export interface Clearance {
  level: number;
  title: string;
  /** XP into the current level and the size of the level. */
  into: number;
  span: number;
}

export function clearance(xp: number): Clearance {
  let level = 1;
  while (xpForLevel(level + 1) <= xp && level < 99) level++;
  const base = xpForLevel(level);
  return { level, title: TITLES[Math.min(TITLES.length - 1, Math.floor((level - 1) / 2))] as string, into: xp - base, span: xpForLevel(level + 1) - base };
}

/** XP for the shift itself (directives add on top). */
export function shiftXp(t: RunTally, seconds: number): number {
  const time = Math.min(60, Math.floor(seconds / 30));
  const result = t.result === 'cleared' ? (t.mode === 'quick' ? 60 : 120) : t.result === 'endless' ? 40 : 0;
  return 20 + time + t.caught * 3 + (t.act - 1) * 15 + result + t.newSpecimens * 25;
}

// ── Console skins (cosmetic unlocks) ─────────────────────────────────────────
export interface Skin {
  id: string;
  name: string;
  level: number;
  /** Swatch for the picker. */
  color: string;
}

export const SKINS: readonly Skin[] = [
  { id: 'night', name: 'Night Shift', level: 1, color: '#5cc8ff' },
  { id: 'phosphor', name: 'Phosphor', level: 3, color: '#7dff8a' },
  { id: 'amber', name: 'Amber Terminal', level: 5, color: '#ffb547' },
  { id: 'ice', name: 'Cold Storage', level: 7, color: '#b8e6ff' },
  { id: 'blood', name: 'Red Room', level: 9, color: '#ff4d6a' },
  { id: 'void', name: 'The Void', level: 12, color: '#e9e3ff' },
];

export function skinUnlocked(id: string, level: number): boolean {
  const s = SKINS.find((k) => k.id === id);
  return s !== undefined && level >= s.level;
}

/** Skins unlocked by moving from one level to another (for the shift report). */
export function skinsBetween(from: number, to: number): Skin[] {
  return SKINS.filter((s) => s.level > from && s.level <= to);
}

// ── Returning players ────────────────────────────────────────────────────────
export function daysBetween(fromMs: number, toMs: number): number {
  return Math.floor((toMs - fromMs) / 86_400_000);
}

export function daysAwayLabel(days: number): string {
  if (days <= 0) return 'a few hours';
  if (days === 1) return 'a day';
  if (days < 7) return `${days} days`;
  if (days < 14) return 'over a week';
  return `${Math.floor(days / 7)} weeks`;
}

export function ordinal(n: number): string {
  const v = n % 100;
  const suffix = v >= 11 && v <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
}

/** Milliseconds until the next 00:00 UTC (when new directives arrive). */
export function msToReset(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - now;
}
