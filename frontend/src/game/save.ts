/**
 * Versioned persistence. localStorage can be unavailable (Safari private mode, sandboxed portal
 * iframes, storage quota), so everything falls back to an in-memory store and never throws.
 */
import type { Streak } from './challenge';
import { SPECIMEN_IDS } from './content';
import type { DayProgress } from './progress';
import type { EndingId, GameState, Mode, Tell } from './types';

export const KEYS = {
  run: 'qz.run.v1',
  meta: 'qz.meta.v1',
  settings: 'qz.settings.v1',
} as const;

export interface Settings {
  master: number;
  sfx: number;
  music: number;
  reduceFlashing: boolean;
  reduceMotion: boolean;
  screenShake: boolean;
  textScale: number;
  showFps: boolean;
  /** Accessibility assist: mimic tells get a subtle outline from the start. */
  assistTells: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  master: 0.8,
  sfx: 0.9,
  music: 0.55,
  reduceFlashing: false,
  reduceMotion: false,
  screenShake: true,
  textScale: 1,
  showFps: false,
  assistTells: false,
};

export interface Meta {
  playerId: string;
  name: string;
  runs: number;
  endings: EndingId[];
  best: Partial<Record<Mode, number>>;
  bestEndless: number;
  tutorialDone: boolean;
  streak: Streak;
  // v2.0 "The Long Night" (all optional in storage, defaulted on load)
  /** Clearance XP. */
  xp: number;
  /** Specimen ids filed in the Mimic Dossier. */
  dossier: string[];
  /** Tells the player has caught at least once (the field guide). */
  tells: Tell[];
  lifetimeCaught: number;
  /** Last visit (ms since epoch), for the welcome-back memo and the Regulars. */
  lastSeen: number;
  /** Real-world time the last shift ended, e.g. "2:14 AM". */
  lastOut: string;
  directives: DayProgress | null;
  skin: string;
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const memory = new Map<string, string>();
const memoryStore: KeyValueStore = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => void memory.set(k, v),
  removeItem: (k) => void memory.delete(k),
};

let backing: KeyValueStore | null = null;

export function storage(): KeyValueStore {
  if (backing) return backing;
  try {
    const ls = globalThis.localStorage;
    const probe = '__qz_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    backing = ls;
  } catch {
    backing = memoryStore;
  }
  return backing;
}

/** Tests inject their own store. */
export function setStorage(store: KeyValueStore | null): void {
  backing = store;
}

function read<T>(key: string): T | null {
  try {
    const raw = storage().getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: string): boolean {
  try {
    storage().setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function isGameState(value: unknown): value is GameState {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<GameState>;
  return v.v === 1 && typeof v.remaining === 'number' && typeof v.seed === 'number' && typeof v.upgrades === 'object' && Array.isArray(v.log);
}

export function loadRun(): GameState | null {
  const value = read<unknown>(KEYS.run);
  return isGameState(value) ? value : null;
}

export function saveRun(serialized: string): boolean {
  return write(KEYS.run, serialized);
}

export function clearRun(): void {
  try {
    storage().removeItem(KEYS.run);
  } catch {
    /* ignore */
  }
}

function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const TELLS: ReadonlySet<Tell> = new Set<Tell>(['future-time', 'joined-future', 'impossible-stats', 'eyes', 'shifting-text', 'knows-you', 'repetition', 'mirror', 'wrong-name']);

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

function isDay(v: unknown): v is DayProgress {
  if (!v || typeof v !== 'object') return false;
  const d = v as Partial<DayProgress>;
  return typeof d.day === 'number' && Array.isArray(d.progress) && d.progress.length === 3 && d.progress.every((x) => typeof x === 'number') && Array.isArray(d.done) && d.done.length === 3 && typeof d.bonus === 'boolean';
}

export function loadMeta(): Meta {
  const stored = read<Partial<Meta>>(KEYS.meta) ?? {};
  const meta: Meta = {
    playerId: typeof stored.playerId === 'string' ? stored.playerId : uuid(),
    name: typeof stored.name === 'string' && /^[a-z0-9_]{3,16}$/.test(stored.name) ? stored.name : 'night_mod',
    runs: typeof stored.runs === 'number' ? stored.runs : 0,
    endings: Array.isArray(stored.endings) ? stored.endings.filter((e): e is EndingId => e === 1 || e === 2 || e === 3) : [],
    best: stored.best && typeof stored.best === 'object' ? stored.best : {},
    bestEndless: typeof stored.bestEndless === 'number' ? stored.bestEndless : 0,
    tutorialDone: stored.tutorialDone === true,
    streak:
      stored.streak && typeof stored.streak.count === 'number' && typeof stored.streak.lastDaily === 'number'
        ? { count: stored.streak.count, lastDaily: stored.streak.lastDaily }
        : { count: 0, lastDaily: 0 },
    xp: num(stored.xp),
    dossier: Array.isArray(stored.dossier) ? [...new Set(stored.dossier.filter((id): id is string => typeof id === 'string' && SPECIMEN_IDS.has(id)))] : [],
    tells: Array.isArray(stored.tells) ? stored.tells.filter((t): t is Tell => typeof t === 'string' && TELLS.has(t as Tell)) : [],
    lifetimeCaught: num(stored.lifetimeCaught),
    lastSeen: num(stored.lastSeen),
    lastOut: typeof stored.lastOut === 'string' ? stored.lastOut.slice(0, 12) : '',
    directives: isDay(stored.directives) ? stored.directives : null,
    skin: typeof stored.skin === 'string' ? stored.skin : 'night',
  };
  if (!stored.playerId) saveMeta(meta);
  return meta;
}

export function saveMeta(meta: Meta): void {
  write(KEYS.meta, JSON.stringify(meta));
}

export function loadSettings(): Settings {
  const stored = read<Partial<Settings>>(KEYS.settings) ?? {};
  const prefersReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return { ...DEFAULT_SETTINGS, reduceMotion: prefersReduced, ...stored };
}

export function saveSettings(settings: Settings): void {
  write(KEYS.settings, JSON.stringify(settings));
}

export function sanitizeName(input: string): string | null {
  const name = input.trim().toLowerCase().replace(/\s+/g, '_');
  return /^[a-z0-9_]{3,16}$/.test(name) ? name : null;
}
