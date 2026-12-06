import { describe, expect, it } from 'vitest';
import { Rng, deriveSeed, hashString } from '../rng';

describe('Rng', () => {
  it('is deterministic for a seed', () => {
    const a = new Rng(1234);
    const b = new Rng(1234);
    for (let i = 0; i < 1000; i++) expect(a.next()).toBe(b.next());
  });

  it('produces values in [0, 1) with a sane mean', () => {
    const r = new Rng(99);
    let sum = 0;
    for (let i = 0; i < 20_000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(sum / 20_000).toBeCloseTo(0.5, 1);
  });

  it('can resume from a saved state', () => {
    const a = new Rng(7);
    a.next();
    a.next();
    const resumed = new Rng(a.state);
    expect(resumed.next()).toBe(a.next());
  });

  it('samples distinct items', () => {
    const r = new Rng(5);
    const picked = r.sample([1, 2, 3, 4, 5, 6], 4);
    expect(new Set(picked).size).toBe(4);
  });

  it('hashes strings stably and derives independent seeds', () => {
    expect(hashString('queue-zero')).toBe(hashString('queue-zero'));
    expect(hashString('a')).not.toBe(hashString('b'));
    expect(deriveSeed(1, 'content')).not.toBe(deriveSeed(1, 'sim'));
  });
});
