import { describe, expect, it } from 'vitest';
import { challengeUrl, judge, liveStreak, nextStreak, parseChallenge } from '../challenge';
import type { ShiftReport } from '../report';

const base: ShiftReport = {
  mode: 'daily', daily: 341, result: 'cleared', seconds: 1900, clockEnd: 0, caught: 30, escaped: 2, mimics: 32, accuracy: 0.95,
  mistakes: 10, decisions: 300, peakRate: 200, peakClock: 0, ending: 1, endingName: 'company employee', cleared: 100_000, remaining: 0,
  blocks: [], restores: 0, bestStreak: 40, overtime: false, splits: [], keys: 0, marks: 0,
};

describe('challenge links', () => {
  it('round-trips a cleared daily through the URL', () => {
    const url = challengeUrl('https://q.example/', base, 'night_mod');
    expect(url).toBe('https://q.example/?vs=night_mod&m=daily&d=341&t=1900');
    expect(parseChallenge(new URL(url).search)).toEqual({ name: 'night_mod', mode: 'daily', daily: 341, seconds: 1900, cleared: null });
  });

  it('rejects malformed or hostile input', () => {
    expect(parseChallenge('?vs=ab&m=daily&t=10')).toBeNull();
    expect(parseChallenge('?vs=night_mod&m=hack&t=10')).toBeNull();
    expect(parseChallenge('?vs=night_mod&m=story')).toBeNull();
    expect(parseChallenge('?vs=night_mod&m=story&t=-5')).toBeNull();
    expect(parseChallenge('?vs=<script>alert(1)</script>&m=story&t=100')?.name).toBe('scriptalert1scri');
  });

  it('breach runs share the plain site link, not a challenge', () => {
    expect(challengeUrl('https://q.example', { ...base, result: 'breach' }, 'x_y')).toBe('https://q.example/');
  });

  it('judges timed and endless results', () => {
    const c = parseChallenge('?vs=rival&m=daily&d=341&t=2000')!;
    expect(judge(c, base)).toEqual({ won: true, margin: 100, unit: 'seconds' });
    expect(judge(c, { ...base, result: 'breach' })?.won).toBe(false);
    expect(judge(c, { ...base, mode: 'quick' })).toBeNull();
    const e = parseChallenge('?vs=rival&m=endless&c=50000')!;
    expect(judge(e, { ...base, mode: 'endless', result: 'endless', cleared: 42_000 })).toEqual({ won: false, margin: 8000, unit: 'posts' });
  });
});

describe('daily streak', () => {
  it('grows on consecutive days, ignores replays, resets after a gap', () => {
    let s = nextStreak(undefined, 10);
    expect(s).toEqual({ count: 1, lastDaily: 10 });
    s = nextStreak(s, 10);
    expect(s.count).toBe(1);
    s = nextStreak(nextStreak(s, 11), 12);
    expect(s.count).toBe(3);
    expect(nextStreak(s, 14)).toEqual({ count: 1, lastDaily: 14 });
  });

  it('is alive today and tomorrow, gone after that', () => {
    const s = { count: 5, lastDaily: 20 };
    expect(liveStreak(s, 20)).toBe(5);
    expect(liveStreak(s, 21)).toBe(5);
    expect(liveStreak(s, 22)).toBe(0);
  });
});
