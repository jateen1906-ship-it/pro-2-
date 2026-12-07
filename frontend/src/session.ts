/**
 * Session orchestration: starting/continuing runs, autosave, finishing, leaderboard submission,
 * meta-progression and telemetry. The only module that knows about engine + store + network.
 */
import { Game } from './game/engine';
import { buildReport, type ShiftReport } from './game/report';
import { nextStreak, parseChallenge } from './game/challenge';
import { hashString, randomSeed } from './game/rng';
import { clearRun, loadMeta, loadRun, loadSettings, saveMeta, saveRun, saveSettings, type Settings } from './game/save';
import type { EndingId, GameEvent, Mode } from './game/types';
import { audio } from './fx/audio';
import { background } from './fx/background';
import { attachFx } from './fx/bridge';
import { particles } from './fx/particles';
import * as api from './net/api';
import { portalGameplay, portalHappyTime } from './net/portal';
import { initTelemetry, track } from './net/telemetry';
import { setSaver } from './store/loop';
import { store } from './store/store';

let detachFx: (() => void) | null = null;
let detachEvents: (() => void) | null = null;
let lastReport: ShiftReport | null = null;
let submitted = new Set<string>();

export function bootstrap(): void {
  const settings = loadSettings();
  store.settings = settings;
  applySettings(settings);
  const meta = loadMeta();
  store.meta = meta;
  initTelemetry(meta.playerId);
  track('session_start', { portal: __PORTAL__, version: __APP_VERSION__, mobile: matchMedia('(pointer: coarse)').matches });
  const saved = loadRun();
  const challenge = readChallenge();
  store.setUi({ screen: 'title', hasSave: saved !== null && saved.phase !== 'ended', challenge });
  if (challenge) track('challenge_open', { mode: challenge.mode });
  setSaver(saveNow);
}

/** Picks a challenge out of the landing URL, then tidies the address bar. */
function readChallenge() {
  if (typeof location === 'undefined') return null;
  const challenge = parseChallenge(location.search);
  if (location.search && !__PORTAL__) history.replaceState(null, '', location.pathname + location.hash);
  return challenge;
}

export function applySettings(s: Settings): void {
  const root = document.documentElement;
  root.style.setProperty('--qz-text-scale', String(s.textScale));
  root.dataset.reduceFlash = String(s.reduceFlashing);
  root.dataset.reduceMotion = String(s.reduceMotion);
  audio.setVolumes(s.master, s.sfx, s.music);
  particles.density = s.reduceMotion ? 0.25 : 1;
  background.motion = s.reduceMotion ? 0 : 1;
}

export function updateSettings(patch: Partial<Settings>): void {
  store.setSettings(patch);
  saveSettings(store.settings);
  applySettings(store.settings);
}

export function saveNow(): void {
  const g = store.game;
  if (!g) return;
  if (g.s.phase === 'playing' || g.s.phase === 'breach' || g.s.phase === 'final') saveRun(g.serialize());
}

function wire(game: Game): void {
  detachFx?.();
  detachEvents?.();
  detachFx = attachFx(game);
  detachEvents = game.on(onGameEvent);
  store.setGame(game);
  applyAct(game.s.act);
}

function applyAct(act: number): void {
  const breakdown = act >= 3;
  document.documentElement.dataset.theme = breakdown ? 'breakdown' : 'night';
  background.show(breakdown ? 'breach' : 'night');
  if (act >= 2) background.preload('breach');
}

function onGameEvent(e: GameEvent): void {
  const g = store.game;
  if (!g) return;
  switch (e.type) {
    case 'act':
      applyAct(e.act);
      track('act_reached', { act: e.act, t: Math.round(g.s.t), mode: g.s.mode });
      saveNow();
      break;
    case 'final':
      portalGameplay(false);
      portalHappyTime();
      track('queue_zero', { t: Math.round(g.s.t), keys: g.s.story.keys, marks: g.s.story.marks });
      saveNow();
      break;
    case 'breach':
      portalGameplay(false);
      track('breach', { act: g.s.act, remaining: Math.round(g.s.remaining), mode: g.s.mode });
      saveNow();
      break;
    case 'ending':
      track('ending', { id: e.id });
      break;
    default:
      break;
  }
}

async function ticket(mode: Mode): Promise<api.RunTicket | null> {
  const meta = store.meta;
  if (!meta) return null;
  try {
    // The shared Daily board is worth a short wait while a sleeping free-tier server wakes up.
    const cold = store.ui.live === null && mode === 'daily';
    return await api.startRun(mode, meta.playerId, meta.name, cold ? 7000 : 2500);
  } catch {
    return null;
  }
}

export async function startRun(mode: Mode): Promise<void> {
  audio.unlock();
  const meta = store.meta ?? loadMeta();
  const daily = mode === 'daily' ? api.dailyNumber() : null;
  const t = await ticket(mode);
  const seed = t?.seed ?? (daily !== null ? hashString(`daily:${daily}`) : mode === 'speedrun' ? hashString(`speedrun:week:${Math.floor(api.dailyNumber() / 7)}`) : randomSeed());
  const game = Game.create({
    mode,
    seed,
    daily: t?.daily ?? daily,
    runId: t?.run_id ?? null,
    runToken: t?.token ?? null,
    intro: !meta.tutorialDone,
  });
  lastReport = null;
  store.setUi({ rank: null, online: t !== null, hasSave: true, upgradeTab: 'throughput', mobileTab: 'queue', paused: false });
  wire(game);
  store.setUi({ screen: 'game' });
  audio.startDrone();
  portalGameplay(true);
  track('run_start', { mode, online: t !== null });
  saveNow();
}

export function continueRun(): void {
  audio.unlock();
  const state = loadRun();
  if (!state) {
    store.setUi({ hasSave: false });
    return;
  }
  const game = new Game(state);
  wire(game);
  store.setUi({ screen: 'game', paused: false });
  if (state.phase === 'playing') {
    audio.startDrone();
    portalGameplay(true);
  }
  track('run_continue', { act: state.act });
}

export function chooseEnding(id: EndingId): void {
  const g = store.game;
  if (!g || !g.chooseEnding(id)) return;
  audio.stopDrone();
  store.setUi({ screen: 'ending' });
  background.show(id === 3 ? 'murmuration' : 'night');
  document.documentElement.dataset.theme = 'night';
  void finishRun();
}

/** Endless shifts end at breach; story players can also clock out from the breach screen. */
export function clockOut(): void {
  const g = store.game;
  if (!g) return;
  g.clockOut();
  audio.stopDrone();
  void finishRun();
  showReport();
}

export function restoreBackup(): void {
  const g = store.game;
  if (!g || !g.restoreCheckpoint()) return;
  applyAct(g.s.act);
  portalGameplay(true);
  track('restore', { act: g.s.act });
  saveNow();
}

export function showReport(): void {
  document.documentElement.dataset.theme = 'night';
  background.show('murmuration');
  store.setUi({ screen: 'report' });
}

export function report(): ShiftReport | null {
  const g = store.game;
  if (!g) return lastReport;
  lastReport ??= buildReport(g.s);
  return lastReport;
}

async function finishRun(): Promise<void> {
  const g = store.game;
  const meta = store.meta;
  if (!g || !meta) return;
  const r = buildReport(g.s);
  lastReport = r;
  clearRun();
  store.setUi({ hasSave: false });

  // Meta progression
  const next = { ...meta, runs: meta.runs + 1, tutorialDone: true, best: { ...meta.best } };
  if (r.ending && !next.endings.includes(r.ending)) next.endings = [...next.endings, r.ending].sort();
  if (r.result === 'cleared') {
    const prev = next.best[r.mode];
    if (prev === undefined || r.seconds < prev) next.best[r.mode] = r.seconds;
  }
  if (r.mode === 'endless') next.bestEndless = Math.max(next.bestEndless, r.cleared);
  if (r.mode === 'daily' && r.daily !== null) next.streak = nextStreak(meta.streak, r.daily);
  saveMeta(next);
  store.setMeta(next);
  track('run_end', { mode: r.mode, result: r.result, seconds: Math.round(r.seconds), caught: r.caught, escaped: r.escaped, ending: r.ending });

  const runId = g.s.run.id;
  const token = g.s.run.token;
  if (!runId || !token || submitted.has(runId)) return;
  submitted.add(runId);
  try {
    const res = await api.finishRun({ runId, token }, meta.playerId, meta.name, r);
    if (res.accepted && res.rank !== null) {
      store.setUi({ rank: { rank: res.rank, total: res.total, percentile: res.percentile ?? 0, shareId: res.share_id } });
    } else if (res.share_id) {
      store.setUi({ rank: { rank: 0, total: res.total, percentile: 0, shareId: res.share_id } });
    }
  } catch {
    submitted.delete(runId);
  }
}

export function backToTitle(): void {
  saveNow();
  portalGameplay(false);
  audio.stopDrone();
  const g = store.game;
  if (g && (g.s.phase === 'ended' || g.s.phase === 'final' && store.ui.screen !== 'game')) {
    store.setGame(null);
  }
  document.documentElement.dataset.theme = 'night';
  background.show('night');
  const saved = loadRun();
  store.setUi({ screen: 'title', hasSave: saved !== null && saved.phase !== 'ended', paused: false, settingsOpen: false });
}

export function abandonRun(): void {
  clearRun();
  store.setGame(null);
  backToTitle();
}

export function resetSubmissions(): void {
  submitted = new Set();
}
