/// <reference types="vite/client" />

declare const __APP_VERSION__: string;
declare const __PORTAL__: boolean;

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string;
  readonly VITE_SITE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
