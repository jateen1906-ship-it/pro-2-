/**
 * Ad layer: one interface over the ad SDKs QUEUE ZERO can ship with. The provider is fixed at build
 * time (__ADS__), so each build carries exactly one SDK, as portals require:
 *   none             itch.io / dev builds: no ads at all
 *   adsense          own website: Google H5 Games Ads (Ad Placement API), needs VITE_ADSENSE_CLIENT
 *   crazygames       CrazyGames SDK v3
 *   poki             Poki SDK v2
 *   gamedistribution GameDistribution HTML5 SDK, needs VITE_GD_GAME_ID
 *
 * Placements are deliberately few and never interrupt a shift:
 *   - an interstitial between shifts (frequency-capped, never before the first shift ends)
 *   - one opt-in rewarded ad on the shift report ("double this shift's XP")
 * Every call is fail-safe: if a blocker or a missing SDK breaks an ad, the game simply carries on.
 */
import { audio } from '../fx/audio';

export type AdProvider = 'none' | 'adsense' | 'crazygames' | 'poki' | 'gamedistribution';

export const AD_PROVIDER: AdProvider = __ADS__;

/** Minimum gap between interstitials (portals and Google also cap on their side). */
const MIDGAME_GAP_MS = 3 * 60_000;
const LOAD_TIMEOUT_MS = 6000;

interface AdBreakParams {
  type: 'start' | 'pause' | 'next' | 'browse' | 'reward' | 'preroll';
  name: string;
  beforeAd?: () => void;
  afterAd?: () => void;
  beforeReward?: (showAdFn: () => void) => void;
  adDismissed?: () => void;
  adViewed?: () => void;
  adBreakDone?: (info: { breakStatus: string }) => void;
}

interface CrazyAdCallbacks {
  adStarted?: () => void;
  adFinished?: () => void;
  adError?: (error: unknown) => void;
}

interface CrazySdkV3 {
  init?: () => Promise<void>;
  ad?: { requestAd: (type: 'midgame' | 'rewarded', callbacks: CrazyAdCallbacks) => void };
}

interface PokiSdkV2 {
  init?: () => Promise<void>;
  commercialBreak?: (onStart?: () => void) => Promise<void>;
  rewardedBreak?: (onStart?: () => void) => Promise<boolean>;
}

interface GdSdk {
  showAd: (type?: 'interstitial' | 'rewarded') => Promise<void>;
  preloadAd?: (type: 'rewarded') => Promise<void>;
}

interface AdWindow {
  adsbygoogle?: unknown[];
  CrazyGames?: { SDK?: CrazySdkV3 };
  PokiSDK?: PokiSdkV2;
  gdsdk?: GdSdk;
  GD_OPTIONS?: { gameId: string; onEvent: (event: { name: string }) => void };
}

const w = (): AdWindow => window as unknown as AdWindow;

let ready: Promise<boolean> | null = null;
let lastAdAt = 0;
let showing = false;
/** GameDistribution reports rewarded completion through a global event. */
let gdRewardGranted = false;

function loadScript(src: string, attrs: Record<string, string> = {}): Promise<boolean> {
  return new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
    const timer = setTimeout(() => resolve(false), LOAD_TIMEOUT_MS);
    s.onload = () => {
      clearTimeout(timer);
      resolve(true);
    };
    s.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    document.head.appendChild(s);
  });
}

function adsensePush(params: AdBreakParams | Record<string, unknown>): void {
  const win = w();
  win.adsbygoogle = win.adsbygoogle ?? [];
  win.adsbygoogle.push(params);
}

/** Load and initialise the build's SDK once. Resolves false when ads are off or unavailable. */
export function initAds(): Promise<boolean> {
  if (ready) return ready;
  ready = (async () => {
    try {
      switch (AD_PROVIDER) {
        case 'adsense': {
          const client = import.meta.env.VITE_ADSENSE_CLIENT;
          if (!client) return false;
          const attrs: Record<string, string> = { 'data-ad-client': client, 'data-ad-frequency-hint': '180s', crossorigin: 'anonymous' };
          if (import.meta.env.VITE_ADS_TEST === 'on') attrs['data-adbreak-test'] = 'on';
          const ok = await loadScript(`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`, attrs);
          if (ok) adsensePush({ preloadAdBreaks: 'on', sound: 'on' });
          return ok;
        }
        case 'crazygames': {
          if (!w().CrazyGames?.SDK && !(await loadScript('https://sdk.crazygames.com/crazygames-sdk-v3.js'))) return false;
          await w().CrazyGames?.SDK?.init?.();
          return Boolean(w().CrazyGames?.SDK?.ad);
        }
        case 'poki': {
          if (!w().PokiSDK && !(await loadScript('https://game-cdn.poki.com/scripts/v2/poki-sdk.js'))) return false;
          await w().PokiSDK?.init?.();
          return Boolean(w().PokiSDK);
        }
        case 'gamedistribution': {
          const gameId = import.meta.env.VITE_GD_GAME_ID;
          if (!gameId) return false;
          w().GD_OPTIONS = {
            gameId,
            onEvent: (event) => {
              if (event.name === 'SDK_REWARDED_WATCH_COMPLETE') gdRewardGranted = true;
            },
          };
          return loadScript('https://html5.api.gamedistribution.com/main.min.js');
        }
        default:
          return false;
      }
    } catch {
      return false;
    }
  })();
  return ready;
}

export const adsEnabled = (): boolean => AD_PROVIDER !== 'none';

function begin(): void {
  showing = true;
  audio.suspend(true);
}

function end(): void {
  showing = false;
  lastAdAt = Date.now();
  audio.suspend(false);
}

/** Interstitial between shifts. Always resolves (after the ad, or at once when none is shown). */
export async function showMidgame(): Promise<void> {
  if (!adsEnabled() || showing || Date.now() - lastAdAt < MIDGAME_GAP_MS) return;
  if (!(await initAds())) return;
  try {
    switch (AD_PROVIDER) {
      case 'adsense':
        await new Promise<void>((resolve) => {
          adsensePush({ type: 'next', name: 'next-shift', beforeAd: begin, afterAd: end, adBreakDone: () => resolve() });
        });
        break;
      case 'crazygames':
        await new Promise<void>((resolve) => {
          const done = () => {
            end();
            resolve();
          };
          w().CrazyGames?.SDK?.ad?.requestAd('midgame', { adStarted: begin, adFinished: done, adError: done });
        });
        break;
      case 'poki':
        await w().PokiSDK?.commercialBreak?.(begin);
        end();
        break;
      case 'gamedistribution':
        begin();
        await w().gdsdk?.showAd('interstitial');
        end();
        break;
      default:
        break;
    }
  } catch {
    if (showing) end();
  }
}

/**
 * Ask for a rewarded ad. Resolves with a function that plays it (true = reward earned), or null when
 * no ad is available, in which case the UI hides the offer. Google only offers a rewarded ad when
 * one is ready, so this may take a moment.
 */
export async function requestRewarded(name: string): Promise<(() => Promise<boolean>) | null> {
  if (!adsEnabled() || !(await initAds())) return null;
  try {
    switch (AD_PROVIDER) {
      case 'adsense':
        return await new Promise((resolve) => {
          let settled = false;
          let finish: ((ok: boolean) => void) | null = null;
          let viewed = false;
          const timer = setTimeout(() => {
            if (!settled) {
              settled = true;
              resolve(null);
            }
          }, LOAD_TIMEOUT_MS);
          adsensePush({
            type: 'reward',
            name,
            beforeAd: begin,
            afterAd: end,
            beforeReward: (showAdFn) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              resolve(
                () =>
                  new Promise<boolean>((done) => {
                    finish = done;
                    showAdFn();
                  }),
              );
            },
            adViewed: () => {
              viewed = true;
            },
            adDismissed: () => {
              viewed = false;
            },
            adBreakDone: () => {
              if (!settled) {
                settled = true;
                clearTimeout(timer);
                resolve(null);
              }
              finish?.(viewed);
            },
          });
        });
      case 'crazygames':
        return () =>
          new Promise<boolean>((resolve) => {
            w().CrazyGames?.SDK?.ad?.requestAd('rewarded', {
              adStarted: begin,
              adFinished: () => {
                end();
                resolve(true);
              },
              adError: () => {
                if (showing) end();
                resolve(false);
              },
            });
          });
      case 'poki':
        return async () => {
          const ok = (await w().PokiSDK?.rewardedBreak?.(begin)) ?? false;
          end();
          return ok;
        };
      case 'gamedistribution':
        await w().gdsdk?.preloadAd?.('rewarded');
        return async () => {
          gdRewardGranted = false;
          begin();
          try {
            await w().gdsdk?.showAd('rewarded');
          } finally {
            end();
          }
          return gdRewardGranted;
        };
      default:
        return null;
    }
  } catch {
    return null;
  }
}

/** Portals (except itch.io) forbid links that send players to other sites. */
export const EXTERNAL_LINKS_ALLOWED = AD_PROVIDER === 'none' || AD_PROVIDER === 'adsense';
