/**
 * External store bridging the mutable game engine to React.
 *
 * The engine mutates its state in place at 60 Hz. React components subscribe with selectors via
 * useSyncExternalStoreWithSelector and only re-render when *their* slice changes; the loop notifies
 * at most ~30 times a second. Hot numbers (the big counter, funds) are additionally written straight
 * to the DOM from the frame loop, bypassing React entirely.
 */
import { useSyncExternalStoreWithSelector } from 'use-sync-external-store/with-selector';
import { Game } from '../game/engine';
import type { Challenge } from '../game/challenge';
import type { Derived, GameState } from '../game/types';
import { DEFAULT_SETTINGS, type Meta, type Settings } from '../game/save';

export type Screen = 'boot' | 'title' | 'game' | 'ending' | 'report';

export interface UiState {
  screen: Screen;
  settingsOpen: boolean;
  paused: boolean;
  mobileTab: 'queue' | 'upgrades' | 'log' | 'settings';
  upgradeTab: 'throughput' | 'detection' | 'systems';
  toast: string | null;
  online: boolean;
  live: { moderated: number; online: number } | null;
  rank: { rank: number; total: number; percentile: number; shareId: string | null } | null;
  hasSave: boolean;
  /** A friend's result from a share link, until the player beats it or dismisses it. */
  challenge: Challenge | null;
  dossierOpen: boolean;
  /** Days since the last visit, when the player comes back after at least a day. */
  welcome: number | null;
  /** What the last shift earned (XP, directives, specimens), for the shift report. */
  progress: ShiftProgress | null;
}

export interface ShiftProgress {
  xp: number;
  levelBefore: number;
  levelAfter: number;
  directives: string[];
  bonus: boolean;
  specimens: string[];
  skins: string[];
  /** The rewarded ad doubled this shift's XP. */
  doubled?: boolean;
}

type Listener = () => void;

class Store {
  game: Game | null = null;
  settings: Settings = DEFAULT_SETTINGS;
  meta: Meta | null = null;
  ui: UiState = {
    screen: 'boot',
    settingsOpen: false,
    paused: false,
    mobileTab: 'queue',
    upgradeTab: 'throughput',
    toast: null,
    online: false,
    live: null,
    rank: null,
    hasSave: false,
    challenge: null,
    dossierOpen: false,
    welcome: null,
    progress: null,
  };
  private version = 0;
  private listeners = new Set<Listener>();

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getVersion = (): number => this.version;

  notify(): void {
    this.version++;
    for (const l of this.listeners) l();
  }

  setUi(patch: Partial<UiState>): void {
    this.ui = { ...this.ui, ...patch };
    this.notify();
  }

  setSettings(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    this.notify();
  }

  setMeta(meta: Meta): void {
    this.meta = meta;
    this.notify();
  }

  setGame(game: Game | null): void {
    this.game = game;
    this.notify();
  }
}

export const store = new Store();

/** A placeholder so selectors never see a null game (screens without a run still render). */
const EMPTY_GAME = Game.create({ mode: 'story', seed: 1, now: 0 });

/** Select a slice of the live game. Return primitives, or pass an equality function for objects. */
export function useGame<T>(selector: (s: GameState, d: Derived) => T, isEqual?: (a: T, b: T) => boolean): T {
  return useSyncExternalStoreWithSelector(
    store.subscribe,
    store.getVersion,
    store.getVersion,
    () => {
      const g = store.game ?? EMPTY_GAME;
      return selector(g.s, g.d);
    },
    isEqual,
  );
}

export function useUi<T>(selector: (ui: UiState) => T, isEqual?: (a: T, b: T) => boolean): T {
  return useSyncExternalStoreWithSelector(store.subscribe, store.getVersion, store.getVersion, () => selector(store.ui), isEqual);
}

export function useSettings(): Settings {
  return useSyncExternalStoreWithSelector(store.subscribe, store.getVersion, store.getVersion, () => store.settings);
}

export function useMeta(): Meta | null {
  return useSyncExternalStoreWithSelector(store.subscribe, store.getVersion, store.getVersion, () => store.meta);
}

export function shallowEqual<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) return false;
  }
  return true;
}

export function game(): Game | null {
  return store.game;
}
