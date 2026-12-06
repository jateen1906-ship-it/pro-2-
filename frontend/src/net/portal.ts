/**
 * Thin adapter for web-game portals. Portals inject their own SDK into the page; we never load
 * third-party scripts ourselves, we only call them when present (Poki: gameplayStart/Stop,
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
