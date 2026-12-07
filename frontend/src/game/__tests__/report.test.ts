import { afterEach, describe, expect, it } from 'vitest';
import { Game } from '../engine';
import { blockColor, buildReport, formatDuration, shareText, type ShiftReport } from '../report';
import { clearRun, loadMeta, loadRun, saveRun, sanitizeName, setStorage, type KeyValueStore } from '../save';

describe('shift report', () => {
  it('formats durations', () => {
    expect(formatDuration(2052)).toBe('34m 12s');
    expect(formatDuration(2052, 'short')).toBe('34:12');
    expect(formatDuration(3723, 'short')).toBe('1:02:03');
  });

  it('colours timeline blocks', () => {
    expect(blockColor({ caught: 0, escaped: 0, minIntegrity: 100, firewallDown: false }, true)).toBe('clean');
    expect(blockColor({ caught: 4, escaped: 1, minIntegrity: 90, firewallDown: false }, true)).toBe('caught');
    expect(blockColor({ caught: 2, escaped: 3, minIntegrity: 80, firewallDown: false }, true)).toBe('escaped');
    expect(blockColor({ caught: 5, escaped: 0, minIntegrity: 20, firewallDown: false }, true)).toBe('breach');
    expect(blockColor(undefined, false)).toBe('empty');
  });

  it('produces a spoiler-free Wordle-style share text', () => {
    const report: ShiftReport = {
      mode: 'daily', daily: 341, result: 'cleared', seconds: 2052, clockEnd: 0, caught: 41, escaped: 3, mimics: 44, accuracy: 0.972,
      mistakes: 12, decisions: 430, peakRate: 212, peakClock: 0, ending: 2, endingName: 'pull the plug', cleared: 100_000, remaining: 0,
      blocks: ['clean', 'clean', 'caught', 'clean', 'escaped', 'clean', 'caught', 'clean', 'clean', 'breach'],
      restores: 0, bestStreak: 80, overtime: false, splits: [], keys: 3, marks: 0,
    };
    const text = shareText(report, 'https://queuezero.gg/?vs=night_mod', 4);
    expect(text).toBe('QUEUE ZERO · daily shift #341 · 🔥4\n34:12 · 41/44 mimics · 97.2%\n🟩🟩🟪🟩🟥🟩🟪🟩🟩🟧\nending 2/3\nbeat my time → https://queuezero.gg/?vs=night_mod');
    expect(text).not.toContain('pull the plug');
  });

  it('builds a report from a live game', () => {
    const g = Game.create({ mode: 'story', seed: 4 });
    const r = buildReport(g.s);
    expect(r.blocks).toHaveLength(10);
    expect(r.result).toBe('breach');
    expect(r.mimics).toBe(0);
  });
});

describe('persistence', () => {
  const mem = new Map<string, string>();
  const store: KeyValueStore = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) };
  afterEach(() => {
    mem.clear();
    setStorage(null);
  });

  it('round-trips a run and rejects foreign data', () => {
    setStorage(store);
    const g = Game.create({ mode: 'story', seed: 12 });
    expect(saveRun(g.serialize())).toBe(true);
    expect(loadRun()?.seed).toBe(12);
    mem.set('qz.run.v1', '{"v":99}');
    expect(loadRun()).toBeNull();
    clearRun();
    expect(loadRun()).toBeNull();
  });

  it('creates a stable anonymous player id', () => {
    setStorage(store);
    const a = loadMeta();
    const b = loadMeta();
    expect(a.playerId).toBe(b.playerId);
    expect(a.name).toBe('night_mod');
  });

  it('sanitises moderator names', () => {
    expect(sanitizeName('Night Mod')).toBe('night_mod');
    expect(sanitizeName('x')).toBeNull();
    expect(sanitizeName('<script>')).toBeNull();
  });
});
