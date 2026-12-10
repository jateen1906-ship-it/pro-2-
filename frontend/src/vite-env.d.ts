/// <reference types="vite/client" />

declare const __APP_VERSION__: string;
declare const __PORTAL__: boolean;
declare const __ADS__: 'none' | 'adsense' | 'crazygames' | 'poki' | 'gamedistribution';

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string;
  readonly VITE_SITE_URL?: string;
  /** Google AdSense publisher id (ca-pub-…) for H5 Games Ads on the website build. */
  readonly VITE_ADSENSE_CLIENT?: string;
  /** "on" serves Google test ads (for checking placements before approval). */
  readonly VITE_ADS_TEST?: string;
  /** GameDistribution game id, for the gamedistribution build. */
  readonly VITE_GD_GAME_ID?: string;
  /** Donation page (Ko-fi, Patreon…). Defaults to the itch.io donation page. */
  readonly VITE_SUPPORT_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
