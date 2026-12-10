import { describe, expect, it } from 'vitest';
import { AD_PROVIDER, adsEnabled, EXTERNAL_LINKS_ALLOWED, requestRewarded, showMidgame } from '../ads';

describe('ads (no provider)', () => {
  it('is a silent no-op when the build has no ad provider', async () => {
    expect(AD_PROVIDER).toBe('none');
    expect(adsEnabled()).toBe(false);
    expect(EXTERNAL_LINKS_ALLOWED).toBe(true);
    await expect(showMidgame()).resolves.toBeUndefined();
    await expect(requestRewarded('double-xp')).resolves.toBeNull();
  });
});
