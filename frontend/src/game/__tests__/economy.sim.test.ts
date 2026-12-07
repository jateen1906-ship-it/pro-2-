/**
 * Economy & pacing simulation. Scripted moderators play complete shifts through the real engine.
 * These numbers are the contract behind the store-page promise: "a 30–45 minute finishable shift".
 * (Bot minutes exclude reading memos and story screens, which add ~2 minutes for humans.)
 */
import { describe, expect, it } from 'vitest';
import { PROFILES, runBot, type SimResult } from '../bot';

const SEEDS = [11, 22, 33, 44, 55];
const avg = (rs: SimResult[], f: (r: SimResult) => number) => rs.reduce((a, r) => a + f(r), 0) / rs.length;

describe('economy simulation', () => {
  const competent = SEEDS.map((seed) => runBot(PROFILES.competent, { seed }));
  const casual = SEEDS.map((seed) => runBot(PROFILES.casual, { seed }));
  const greedy = SEEDS.map((seed) => runBot(PROFILES.greedy, { seed }));
  const expert = SEEDS.map((seed) => runBot(PROFILES.expert, { seed }));

  it('a competent moderator clears the shift in 25–50 minutes with integrity to spare', () => {
    for (const r of competent) {
      expect(r.finished).toBe(true);
      expect(r.minutes).toBeGreaterThanOrEqual(25);
      expect(r.minutes).toBeLessThanOrEqual(50);
      expect(r.integrityMin).toBeGreaterThan(20);
      expect(r.ending).toBe(2); // quarantined user_4471 three times → root keys 3/3
    }
  });

  it('a casual moderator still finishes before the 45-minute (06:00 AM) deadline', () => {
    for (const r of casual) {
      expect(r.finished).toBe(true);
      expect(r.minutes).toBeLessThanOrEqual(45);
    }
  });

  it('Act I is short and punchy: posts flying by within the first ~5–9 minutes', () => {
    for (const r of competent) expect(r.actMinutes[0]).toBeLessThanOrEqual(9);
    for (const r of expert) expect(r.actMinutes[0]).toBeLessThanOrEqual(6);
  });

  it('every act carries real weight (no act is skipped in under a minute)', () => {
    for (const r of competent) for (const m of r.actMinutes) expect(m).toBeGreaterThanOrEqual(1);
  });

  it('validates the core tension: pure throughput lets far more mimics through', () => {
    expect(avg(greedy, (r) => r.escaped)).toBeGreaterThan(avg(competent, (r) => r.escaped) * 2);
    expect(avg(greedy, (r) => r.integrityMin)).toBeLessThan(avg(competent, (r) => r.integrityMin));
    expect(avg(greedy, (r) => r.peakRate)).toBeGreaterThan(avg(competent, (r) => r.peakRate));
  });

  it('skill is rewarded: experts are faster than casual players', () => {
    expect(avg(expert, (r) => r.minutes)).toBeLessThan(avg(casual, (r) => r.minutes));
  });

  it('the gate path (approving user_4471, accepting free upgrades) unlocks ending 3', () => {
    expect(greedy.every((r) => r.ending === 3)).toBe(true);
  });

  it('endless mode keeps escalating without crashing', () => {
    const r = runBot(PROFILES.competent, { seed: 3, mode: 'endless', maxMinutes: 25 });
    expect(r.phase === 'playing' || r.phase === 'breach' || r.phase === 'ended').toBe(true);
    expect(r.caught).toBeGreaterThan(10);
  });

  it('speedrun mode never blocks on memos', () => {
    const r = runBot(PROFILES.expert, { seed: 8, mode: 'speedrun' });
    expect(r.finished).toBe(true);
  });

  it('Quick Shift tells the whole story in about ten minutes', () => {
    const quick = SEEDS.map((seed) => runBot(PROFILES.competent, { seed, mode: 'quick' }));
    const quickCasual = SEEDS.map((seed) => runBot(PROFILES.casual, { seed, mode: 'quick' }));
    const quickGreedy = SEEDS.map((seed) => runBot(PROFILES.greedy, { seed, mode: 'quick' }));
    for (const r of [...quick, ...quickCasual]) {
      expect(r.finished).toBe(true);
      expect(r.minutes).toBeGreaterThanOrEqual(5);
      expect(r.minutes).toBeLessThanOrEqual(12);
      for (const m of r.actMinutes) expect(m).toBeGreaterThanOrEqual(0.5);
    }
    // Same story, same choices: the root-key and gate paths both survive the faster pace.
    expect(quick.every((r) => r.ending === 2)).toBe(true);
    expect(quickGreedy.every((r) => r.ending === 3)).toBe(true);
    // Still faster than the server's anti-cheat floor would ever reject (4 minutes).
    for (const r of quickGreedy) expect(r.minutes).toBeGreaterThan(4.2);
    expect(avg(quickGreedy, (r) => r.escaped)).toBeGreaterThan(avg(quick, (r) => r.escaped) * 2);
  });
});
