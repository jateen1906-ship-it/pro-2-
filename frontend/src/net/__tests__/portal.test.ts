import { describe, expect, it } from 'vitest';
import { itchPageFrom } from '../portal';

describe('itchPageFrom', () => {
  it('keeps the full game page when the referrer has a path', () => {
    expect(itchPageFrom('https://nightdev.itch.io/queue-zero/')).toBe('https://nightdev.itch.io/queue-zero');
  });

  it('assumes the project slug when only the origin comes through', () => {
    expect(itchPageFrom('https://nightdev.itch.io/')).toBe('https://nightdev.itch.io/queue-zero');
  });

  it('ignores anything that is not an itch.io page', () => {
    expect(itchPageFrom('')).toBeNull();
    expect(itchPageFrom('https://www.crazygames.com/game/queue-zero')).toBeNull();
    expect(itchPageFrom('https://itch.io.evil.example/')).toBeNull();
    expect(itchPageFrom('http://nightdev.itch.io/')).toBeNull();
    expect(itchPageFrom('not a url')).toBeNull();
  });
});
