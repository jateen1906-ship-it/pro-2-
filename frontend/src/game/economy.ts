import {
  ACT2_AT,
  ACT3_AT,
  BOSS_AT,
  ACT3_RATE_CAP,
  BOSS_RATE_FACTOR,
  CLOCK_SCALE,
  COMBO_CAP,
  FOCUS_MIMIC_CHANCE,
  FREEZE_SLOW,
  HAZARD,
  NODE_COUNT,
  NODE_THROUGHPUT,
  PAY_AUTO,
  PAY_DECISION,
  QUICK_MIMIC_BOOST,
  paceOf,
  STREAM_MIMIC_RATE,
  TOTAL_POSTS,
} from './balance';
import { AUTOBLOCK_RATE, INTERN_RATE, LANES, MACRO_EXTRA, SCAN_BASE, SCAN_CAPACITY, WARDEN_MULT } from './upgrades';
import type { Derived, GameState } from './types';

export const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function comboMultiplier(streak: number): number {
  return Math.min(COMBO_CAP, 1 + Math.floor(Math.sqrt(streak / 3)));
}

/** Posts remaining as used for pacing; in Endless the queue is bottomless so we count down from 100k once. */
export function pacingRemaining(s: GameState): number {
  return s.mode === 'endless' ? Math.max(0, TOTAL_POSTS - s.cleared) : s.remaining;
}

/** 0..1 progress through the current act. */
export function actProgress(s: GameState): number {
  const r = pacingRemaining(s);
  switch (s.act) {
    case 1: return clamp((TOTAL_POSTS - r) / (TOTAL_POSTS - ACT2_AT), 0, 1);
    case 2: return clamp((ACT2_AT - r) / (ACT2_AT - ACT3_AT), 0, 1);
    case 3: return clamp((ACT3_AT - r) / (ACT3_AT - BOSS_AT), 0, 1);
    case 4: return clamp((BOSS_AT - r) / BOSS_AT, 0, 1);
  }
}

/** How subtle mimics are (0 = three obvious tells, 1 = one subtle tell). */
export function difficulty(s: GameState): number {
  const r = pacingRemaining(s);
  return clamp((ACT2_AT - r) / (ACT2_AT - BOSS_AT), 0, 1);
}

/** Endless keeps escalating after the first 100,000. */
function endlessPressure(s: GameState): number {
  if (s.mode !== 'endless' || s.cleared <= TOTAL_POSTS) return 1;
  return Math.min(3, 1 + (s.cleared - TOTAL_POSTS) / 60_000);
}

export function automationRate(s: GameState): number {
  const u = s.upgrades;
  const lanes = LANES[u.lanes] ?? 4;
  const base = (AUTOBLOCK_RATE[u.autoblock] ?? 30) + u.interns * INTERN_RATE;
  const rate = base * lanes * (WARDEN_MULT[u.warden] ?? 10) * (u.warden5 ? 1.6 : 1);
  return rate;
}

export function detectionFor(s: GameState, autoRate: number): { detection: number; capacity: number } {
  const lv = s.upgrades.scanner;
  const capacity = SCAN_CAPACITY[lv] ?? 180;
  if (lv <= 0) return { detection: 0, capacity };
  const base = SCAN_BASE[lv] ?? 0.96;
  let detection = base * (autoRate <= capacity ? 1 : Math.pow(capacity / autoRate, 0.6));
  if (s.upgrades.warden >= 4) detection *= 0.65; // WARDEN-4 "agrees with them"
  if (s.freeze.active > 0) detection += 0.25; // slow motion: the scanner sees more
  return { detection: clamp(detection, 0, 0.99), capacity };
}

export function streamMimicRate(s: GameState, autoRate: number): number {
  if (s.act === 1 || s.graceT > 0 || s.phase !== 'playing') return 0;
  const p = actProgress(s);
  let base: number;
  if (s.act === 2) base = lerp(STREAM_MIMIC_RATE.act2[0], STREAM_MIMIC_RATE.act2[1], p);
  else if (s.act === 3) base = lerp(STREAM_MIMIC_RATE.act3[0], STREAM_MIMIC_RATE.act3[1], p);
  else base = STREAM_MIMIC_RATE.boss;
  // Throughput pressure: the faster the queue moves, the more mimics ride along.
  const pressure = 0.6 + 0.4 * Math.min(4, autoRate / 80);
  let rate = base * pressure * endlessPressure(s);
  if (s.upgrades.warden >= 4) rate *= 1.4;
  if (s.upgrades.warden5) rate *= 1.3;
  if (s.mode === 'quick') rate *= QUICK_MIMIC_BOOST;
  return rate;
}

export function focusMimicChance(s: GameState): number {
  if (s.act === 1) return 0;
  const p = actProgress(s);
  const chance = s.act === 2 ? lerp(FOCUS_MIMIC_CHANCE.act2[0], FOCUS_MIMIC_CHANCE.act2[1], p) : lerp(FOCUS_MIMIC_CHANCE.act3[0], FOCUS_MIMIC_CHANCE.act3[1], p);
  return Math.min(0.3, chance * endlessPressure(s));
}

export function corruptionOf(s: GameState): number {
  let c = (100 - s.integrity) / 100;
  if (s.act >= 3) c += 0.15;
  if (s.act === 4) c += 0.1;
  if (s.overtime) c += 0.1;
  return clamp(c, 0, 1);
}

export function tierOf(corruption: number): 0 | 1 | 2 | 3 | 4 {
  if (corruption < 0.15) return 0;
  if (corruption < 0.35) return 1;
  if (corruption < 0.55) return 2;
  if (corruption < 0.75) return 3;
  return 4;
}

export function healthyNodes(s: GameState): number {
  if (!s.boss) return NODE_COUNT;
  let n = 0;
  for (const node of s.boss.nodes) if (node === 0 || node === 1) n++;
  return n;
}

export function computeDerived(s: GameState): Derived {
  const u = s.upgrades;
  const lanes = LANES[u.lanes] ?? 4;
  const comboMult = comboMultiplier(s.streak);
  const autoRate = automationRate(s);
  const healthy = healthyNodes(s);
  let clearRate = autoRate;
  // Act III: the network fights back. Automation runs at half speed, throttled.
  if (s.act === 3) clearRate = Math.min(autoRate * 0.5, ACT3_RATE_CAP);
  // Purge Protocol: posts only clear through healthy clusters, and only while the firewall holds.
  if (s.boss) clearRate = s.boss.down ? 0 : Math.min(autoRate * BOSS_RATE_FACTOR, NODE_THROUGHPUT * healthy);
  const pace = paceOf(s.mode);
  clearRate *= pace;
  if (s.freeze.active > 0) clearRate *= FREEZE_SLOW;
  if (s.phase !== 'playing') clearRate = 0;

  const hazard = HAZARD[s.act] * pace;
  const { detection, capacity } = detectionFor(s, autoRate);
  const corruption = corruptionOf(s);

  let projectedClock: number | null = null;
  if (s.mode !== 'endless' && s.remaining > 0) {
    const hist = s.stats.rateHist;
    const window = hist.slice(-30);
    const avg = window.length >= 5 ? window.reduce((a, b) => a + b, 0) / window.length : s.stats.rate;
    if (avg > 0.5) projectedClock = s.clock + (s.remaining / avg) * CLOCK_SCALE * pace;
  }

  return {
    lanes,
    interns: u.interns,
    batch: Math.round((1 + Math.floor((MACRO_EXTRA[u.macros] ?? 32) * (s.act >= 3 ? 0.5 : 1))) * pace),
    comboMult,
    autoRate,
    clearRate,
    payManual: PAY_DECISION * comboMult * hazard,
    payAuto: PAY_AUTO * hazard,
    bounty: (3 + 0.5 * Math.sqrt(autoRate)) * hazard,
    detection,
    scanCapacity: capacity,
    mimicRate: streamMimicRate(s, autoRate),
    focusMimicChance: focusMimicChance(s),
    corruption,
    tier: tierOf(corruption),
    projectedClock,
    healthyNodes: healthy,
  };
}
