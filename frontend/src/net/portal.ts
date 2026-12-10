/**
 * Thin adapter for web-game portals. Gameplay events go to whichever portal SDK is present (the
 * portal-specific builds load it in net/ads.ts; the itch.io build loads none) (Poki: gameplayStart/Stop,
 * CrazyGames SDK v3: game.gameplayStart/Stop and happytime for big moments).
 */
interface PokiSdk {
  gameplayStart?: () => void;
  gameplayStop?: () => void;
  gameLoadingFinished?: () => void;
}

interface CrazySdk {
  SDK?: { game?: { gameplayStart?: () => void; gameplayStop?: () => void; happytime?: () => void; loadingStop?: () => void } };
}

declare global {
  interface Window {
    PokiSDK?: PokiSdk;
    CrazyGames?: CrazySdk;
  }
}

let playing = false;

function safe(fn: (() => void) | undefined): void {
  try {
    fn?.();
  } catch {
    /* portal SDKs must never break the game */
  }
}

export function portalLoaded(): void {
  safe(window.PokiSDK?.gameLoadingFinished);
  safe(window.CrazyGames?.SDK?.game?.loadingStop);
}

export function portalGameplay(active: boolean): void {
  if (active === playing) return;
  playing = active;
  if (active) {
    safe(window.PokiSDK?.gameplayStart);
    safe(window.CrazyGames?.SDK?.game?.gameplayStart);
  } else {
    safe(window.PokiSDK?.gameplayStop);
    safe(window.CrazyGames?.SDK?.game?.gameplayStop);
  }
}

export function portalHappyTime(): void {
  safe(window.CrazyGames?.SDK?.game?.happytime);
}

/*
 * Where a portal build is being played. On itch.io the game runs in an iframe on *.itch.zone and
 * the referrer is the game's itch.io page; with the default referrer policy only its origin
 * (https://<user>.itch.io/) comes through, so the project slug is assumed to be `queue-zero`.
 */
export const ITCH_SLUG = 'queue-zero';

/** The public itch.io page; its /purchase path is the donation page. */
export const ITCH_PAGE = 'https://jateen1906-ship-it.itch.io/queue-zero';

/** The itch.io game page for a referrer, or null when the referrer is not an itch.io page. */
export function itchPageFrom(referrer: string): string | null {
  if (!referrer) return null;
  try {
    const u = new URL(referrer);
    if (u.protocol !== 'https:' || !/^[a-z0-9-]+\.itch\.io$/.test(u.hostname)) return null;
    const path = u.pathname.length > 1 ? u.pathname.replace(/\/$/, '') : `/${ITCH_SLUG}`;
    return `${u.origin}${path}`;
  } catch {
    return null;
  }
}

export function itchPage(): string | null {
  return __PORTAL__ && typeof document !== 'undefined' ? itchPageFrom(document.referrer) : null;
}
