import { describe, expect, it } from 'vitest';
import { formatClock, generatePost, generateStoryPost } from '../content';
import { Rng } from '../rng';
import type { PostKind } from '../types';

const LIVE_TOKENS = new Set(['localTime', 'elapsed', 'windowW', 'cursorX', 'cursorY', 'weekday', 'device', 'streak', 'realTimePlus3', 'playerName', 'shiftNo', 'daysAway', 'lifetimeCaught', 'lastOut', 'endingsLeft', 'dossierCount']);

function ctx(id: number, difficulty: number) {
  return { id, clock: 2 * 3600 + 14 * 60, difficulty, scanner: 2, lastVerdict: 'delete' as const };
}

describe('post generator', () => {
  it('never leaks unresolved template slots', () => {
    const rng = new Rng(42);
    for (const kind of ['clean', 'spam', 'mimic'] as PostKind[]) {
      for (let i = 0; i < 1500; i++) {
        const post = generatePost(rng, kind, ctx(i, (i % 10) / 9));
        const texts = [post.body, post.morphTo ?? '', post.attachment?.title ?? '', post.attachment?.subtitle ?? '', post.name, post.handle];
        for (const text of texts) {
          expect(text).not.toMatch(/undefined|null/);
          for (const m of text.matchAll(/\{(\w+)\}/g)) expect(LIVE_TOKENS.has(m[1] ?? '')).toBe(true);
        }
        if (kind !== 'mimic') expect(post.likes).toMatch(/^\d+$/);
      }
    }
  });

  it('keeps policy readable: only spam carries shady links, clean posts never do', () => {
    const rng = new Rng(7);
    for (let i = 0; i < 1000; i++) {
      const clean = generatePost(rng, 'clean', ctx(i, 0));
      expect(clean.attachment?.type).not.toBe('link');
      expect(clean.tells).toHaveLength(0);
      const spam = generatePost(rng, 'spam', ctx(i, 0));
      const scammy = spam.attachment?.type === 'link' || /DM|\$|gift card|password|follow|invest|crypto|bank|earn|send|wholesale|bot|singles|profile|link in bio/i.test(spam.body);
      expect(scammy).toBe(true);
    }
  });

  it('gives every mimic at least one tell, and fewer, subtler tells late in the shift', () => {
    const rng = new Rng(3);
    let early = 0;
    let late = 0;
    for (let i = 0; i < 600; i++) {
      const a = generatePost(rng, 'mimic', ctx(i, 0));
      const b = generatePost(rng, 'mimic', ctx(i, 1));
      expect(a.tells.length).toBeGreaterThan(0);
      expect(b.tells.length).toBeGreaterThan(0);
      early += a.tells.length;
      late += b.tells.length;
    }
    expect(early / 600).toBeGreaterThan(late / 600);
  });

  it('builds story posts for user_4471', () => {
    const post = generateStoryPost(new Rng(1), 'e2', ctx(1, 0.5));
    expect(post.story).toBe('e2');
    expect(post.kind).toBe('mimic');
    expect(post.body).toMatch(/level 4 auto-moderator/);
  });

  it('formats a 12-hour clock', () => {
    expect(formatClock(0)).toBe('12:00 AM');
    expect(formatClock(2 * 3600 + 14 * 60)).toBe('2:14 AM');
    expect(formatClock(13 * 3600 + 5 * 60 + 9, true)).toBe('1:05:09 PM');
    expect(formatClock(-60)).toBe('11:59 PM');
  });
});
