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
import { portalGameplay, portalHappyTime, portalLoaded } from './net/portal';
import { adsEnabled, initAds, showMidgame } from './net/ads';
import { initTelemetry, track } from './net/telemetry';
import { setSaver } from './store/loop';
import { store, type ShiftProgress } from './store/store';
import { FAMILY_NAMES, SPECIMENS } from './game/content';
import { clearance, currentDay, daysAwayLabel, daysBetween, directivesFor, emptyTally, ordinal, preview, settle, shiftXp, SKINS, skinsBetween, skinUnlocked, type RunTally } from './game/progress';
import type { Meta } from './game/save';
import type { GameState, Tell } from './game/types';
import { setPlayerMemory } from './ui/format';

let detachFx: (() => void) | null = null;
let detachEvents: (() => void) | null = null;
let lastReport: ShiftReport | null = null;
let submitted = new Set<string>();

/** Event-only parts of the current shift's directive tally (the rest is read from the state). */
let runExtras = { signalCatches: 0, trapCatches: 0, tells: [] as Tell[], newSpecimens: [] as string[] };
let announced = new Set<number>();
/** Days away measured at boot, before lastSeen is refreshed. */
let awayDays = -1;
/** Shifts finished this visit: interstitials only ever play between shifts, never before the first. */
let shiftsThisVisit = 0;

export function bootstrap(): void {
  const settings = loadSettings();
  store.settings = settings;
  applySettings(settings);
  const loaded = loadMeta();
  const now = Date.now();
  awayDays = loaded.lastSeen > 0 ? daysBetween(loaded.lastSeen, now) : -1;
  const meta: Meta = { ...loaded, lastSeen: now, skin: skinUnlocked(loaded.skin, clearance(loaded.xp).level) ? loaded.skin : 'night' };
  saveMeta(meta);
  store.meta = meta;
  applySkin(meta.skin);
  remember(meta);
  initTelemetry(meta.playerId);
  track('session_start', { portal: __PORTAL__, version: __APP_VERSION__, mobile: matchMedia('(pointer: coarse)').matches });
  const saved = loadRun();
  const challenge = readChallenge();
  store.setUi({ screen: 'title', hasSave: saved !== null && saved.phase !== 'ended', challenge, welcome: awayDays >= 1 ? awayDays : null });
  if (challenge) track('challenge_open', { mode: challenge.mode });
  if (awayDays >= 1) track('return_visit', { days: awayDays });
  setSaver(saveNow);
  if (adsEnabled()) void initAds().then(() => portalLoaded());
}

/** Picks a challenge out of the landing URL, then tidies the address bar. */
function readChallenge() {
  if (typeof location === 'undefined') return null;
  const challenge = parseChallenge(location.search);
  if (location.search && !__PORTAL__) history.replaceState(null, '', location.pathname + location.hash);
  return challenge;
}

// ── Long-term progression ────────────────────────────────────────────────────
export function applySkin(id: string): void {
  document.documentElement.dataset.skin = SKINS.some((s) => s.id === id) ? id : 'night';
}

export function setSkin(id: string): void {
  const meta = store.meta;
  if (!meta || !skinUnlocked(id, clearance(meta.xp).level)) return;
  commitMeta({ ...meta, skin: id });
  applySkin(id);
  track('skin', { id });
}

function commitMeta(next: Meta): void {
  saveMeta(next);
  store.setMeta(next);
  remember(next);
}

/** Feed what the Regulars "remember" into the live token resolver. */
function remember(meta: Meta): void {
  setPlayerMemory({
    playerName: meta.name,
    shiftNo: ordinal(meta.runs + 1),
    daysAway: awayDays >= 0 ? daysAwayLabel(awayDays) : 'a long time',
    lifetimeCaught: String(meta.lifetimeCaught),
    lastOut: meta.lastOut || 'midnight',
    endingsLeft: ['none', 'one', 'two', 'three'][3 - meta.endings.length] ?? 'three',
    dossierCount: meta.dossier.length === 0 ? 'none' : String(meta.dossier.length),
  });
}

/** Reward for the opt-in ad on the shift report: the shift's XP again (once per shift). */
export function doubleShiftXp(): void {
  const meta = store.meta;
  const p = store.ui.progress;
  if (!meta || !p || p.doubled) return;
  const before = clearance(meta.xp).level;
  const next = { ...meta, xp: meta.xp + p.xp };
  const after = clearance(next.xp).level;
  commitMeta(next);
  store.setUi({
    progress: { ...p, xp: p.xp * 2, doubled: true, levelAfter: after, skins: [...p.skins, ...skinsBetween(before, after).map((s) => s.name)] },
    toast: `+${p.xp} bonus XP`,
  });
  track('reward_ad', { placement: 'double-xp' });
}

export function dismissWelcome(): void {
  store.setUi({ welcome: null });
}

function tallyOf(s: GameState, result: RunTally['result']): RunTally {
  return {
    ...emptyTally(s.mode),
    result,
    caught: s.caught,
    escaped: s.escaped,
    bestStreak: s.bestStreak,
    act: s.act,
    decisions: s.decisions,
    falsePositives: s.stats.falsePositives,
    signalCatches: runExtras.signalCatches,
    trapCatches: runExtras.trapCatches,
    tells: runExtras.tells,
    newSpecimens: runExtras.newSpecimens.length,
  };
}

function resetExtras(): void {
  runExtras = { signalCatches: 0, trapCatches: 0, tells: [], newSpecimens: [] };
  announced = new Set();
}

/** File new specimens/tells at once (so a refresh never loses them) and announce met directives. */
function onCaught(e: Extract<GameEvent, { type: 'caught' }>, s: GameState): void {
  if (e.source === 'signal') runExtras.signalCatches++;
  if (e.source === 'trap') runExtras.trapCatches++;
  for (const t of e.tells ?? []) if (!runExtras.tells.includes(t)) runExtras.tells.push(t);
  const meta = store.meta;
  if (meta) {
    let next = meta;
    const newTells = (e.tells ?? []).filter((t) => !meta.tells.includes(t));
    if (newTells.length > 0) next = { ...next, tells: [...next.tells, ...newTells] };
    if (e.specimen && !meta.dossier.includes(e.specimen) && SPECIMENS.some((x) => x.id === e.specimen)) {
      next = { ...next, dossier: [...next.dossier, e.specimen] };
      runExtras.newSpecimens.push(e.specimen);
      const fam = SPECIMENS.find((x) => x.id === e.specimen)?.family;
      store.setUi({ toast: `NEW SPECIMEN FILED · ${fam ? FAMILY_NAMES[fam] : 'unknown'} · ${next.dossier.length}/${SPECIMENS.length}` });
      track('specimen', { id: e.specimen, total: next.dossier.length });
    }
    if (next !== meta) commitMeta(next);
  }
  checkDirectives(s);
}

function checkDirectives(s: GameState): void {
  const meta = store.meta;
  if (!meta) return;
  const today = api.dailyNumber();
  const day = currentDay(meta.directives, today);
  const defs = directivesFor(today);
  const now = preview(day, defs, tallyOf(s, null));
  defs.forEach((d, i) => {
    if (!day.done[i] && !announced.has(i) && (now[i] ?? 0) >= d.target) {
      announced.add(i);
      store.setUi({ toast: `DIRECTIVE MET · ${d.text} · +${d.xp} XP at clock-out` });
    }
  });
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
    case 'caught':
      onCaught(e, g.s);
      break;
    case 'act':
      applyAct(e.act);
      checkDirectives(g.s);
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
  if (shiftsThisVisit > 0) await showMidgame();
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
  resetExtras();
  store.setUi({ rank: null, progress: null, online: t !== null, hasSave: true, upgradeTab: 'throughput', mobileTab: 'queue', paused: false });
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
  resetExtras();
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

  // Directives and clearance (cosmetic; never touches the run economy or the leaderboard).
  const today = api.dailyNumber();
  const defs = directivesFor(today);
  const tally = tallyOf(g.s, r.result);
  const settlement = settle(currentDay(meta.directives, today), defs, tally);
  const gained = shiftXp(tally, r.seconds) + settlement.xp;
  const before = clearance(meta.xp).level;
  next.xp = meta.xp + gained;
  next.directives = settlement.day;
  next.lifetimeCaught = meta.lifetimeCaught + r.caught;
  next.lastOut = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const after = clearance(next.xp).level;
  const progress: ShiftProgress = {
    xp: gained,
    levelBefore: before,
    levelAfter: after,
    directives: settlement.completed.map((i) => defs[i]?.text ?? ''),
    bonus: settlement.bonus,
    specimens: [...runExtras.newSpecimens],
    skins: skinsBetween(before, after).map((s) => s.name),
  };
  commitMeta(next);
  shiftsThisVisit++;
  store.setUi({ progress });
  for (const i of settlement.completed) track('directive_done', { id: defs[i]?.id, day: today });
  if (after > before) track('level_up', { level: after });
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
