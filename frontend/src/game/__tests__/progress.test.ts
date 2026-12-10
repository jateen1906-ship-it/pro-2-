import { describe, expect, it } from 'vitest';
import { generatePost, SPECIMENS, SPECIMEN_IDS } from '../content';
import { Rng } from '../rng';
import { clearance, currentDay, DIRECTIVES, directivesFor, emptyTally, freshDay, msToReset, ordinal, preview, settle, skinsBetween, xpForLevel } from '../progress';

describe('daily directives', () => {
  it('are the same three for everyone on a given day, and change between days', () => {
    const a = directivesFor(344).map((d) => d.id);
    expect(a).toEqual(directivesFor(344).map((d) => d.id));
    expect(new Set(a).size).toBe(3);
    const days = new Set(Array.from({ length: 10 }, (_, i) => directivesFor(300 + i).map((d) => d.id).join()));
    expect(days.size).toBeGreaterThan(5);
  });

  it('never picks two directives of the same family', () => {
    for (let day = 1; day < 400; day++) {
      const fam = directivesFor(day).map((d) => d.id.split(/[-:]/)[0]);
      expect(new Set(fam).size).toBe(3);
    }
  });

  it('sums across shifts or keeps the best shift, and pays each directive once', () => {
    const sum = DIRECTIVES.find((d) => d.id === 'catch-15')!;
    const best = DIRECTIVES.find((d) => d.id === 'streak-25')!;
    const clear = DIRECTIVES.find((d) => d.id === 'clear-any')!;
    const defs = [sum, best, clear];
    let day = freshDay(1);
    const t1 = { ...emptyTally('story'), result: 'breach' as const, caught: 9, bestStreak: 20 };
    const s1 = settle(day, defs, t1);
    expect(s1.day.progress).toEqual([9, 20, 0]);
    expect(s1.completed).toEqual([]);
    day = s1.day;
    const t2 = { ...emptyTally('quick'), result: 'cleared' as const, caught: 7, bestStreak: 12 };
    const s2 = settle(day, defs, t2);
    expect(s2.day.progress).toEqual([15, 20, 1]);
    expect(s2.completed).toEqual([0, 2]);
    expect(s2.xp).toBe(sum.xp + clear.xp);
    const s3 = settle(s2.day, defs, { ...t2, bestStreak: 30 });
    expect(s3.completed).toEqual([1]);
    expect(s3.bonus).toBe(true);
    expect(s3.xp).toBe(best.xp + 100);
    expect(settle(s3.day, defs, { ...t2, bestStreak: 30 }).xp).toBe(0);
  });

  it('previews live progress without committing it, and resets stale days', () => {
    const defs = directivesFor(10);
    const p = freshDay(10);
    preview(p, defs, { ...emptyTally('story'), caught: 50 });
    expect(p.progress).toEqual([0, 0, 0]);
    expect(currentDay(p, 11).day).toBe(11);
    expect(currentDay(p, 10)).toBe(p);
  });
});

describe('clearance', () => {
  it('levels up monotonically', () => {
    expect(clearance(0).level).toBe(1);
    expect(clearance(xpForLevel(2)).level).toBe(2);
    expect(clearance(xpForLevel(2) - 1).level).toBe(1);
    const c = clearance(xpForLevel(5) + 10);
    expect(c.level).toBe(5);
    expect(c.into).toBe(10);
    expect(c.span).toBe(xpForLevel(6) - xpForLevel(5));
    expect(clearance(1e9).title).toBe('The Last Moderator');
  });

  it('reports skins unlocked between two levels', () => {
    expect(skinsBetween(2, 5).map((s) => s.id)).toEqual(['phosphor', 'amber']);
    expect(skinsBetween(5, 5)).toEqual([]);
  });
});

describe('dossier specimens', () => {
  it('have unique ids', () => {
    expect(SPECIMEN_IDS.size).toBe(SPECIMENS.length);
  });

  it('are tagged on every generated mimic', () => {
    const rng = new Rng(7);
    for (let i = 0; i < 400; i++) {
      const post = generatePost(rng, 'mimic', { id: i, clock: 3600, difficulty: (i % 10) / 10, scanner: 0, lastVerdict: 'approve' });
      expect(post.specimen && SPECIMEN_IDS.has(post.specimen)).toBe(true);
    }
  });
});

describe('helpers', () => {
  it('formats ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st', '111th']);
  });

  it('counts down to 00:00 UTC', () => {
    expect(msToReset(Date.UTC(2026, 11, 10, 23, 0))).toBe(3_600_000);
  });
});
