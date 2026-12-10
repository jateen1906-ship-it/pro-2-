/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { defineConfig, loadEnv, type Plugin, type PluginOption } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/**
 * Two build flavours:
 *  - default ("web"): served from the site root behind Nginx, installable PWA, talks to the FastAPI backend.
 *  - "portal": relative asset paths and no service worker, so the dist/ folder can be zipped and uploaded
 *    to itch.io / CrazyGames / Poki / Game Jolt (they serve games from sub-paths inside iframes).
 */
/**
 * Search + link-preview metadata. Crawlers need absolute URLs, which only exist once the public site
 * URL is known (VITE_SITE_URL at build time); robots.txt and sitemap.xml are generated to match.
 */
function seo(site: string | undefined): Plugin {
  const root = site?.replace(/\/$/, '');
  return {
    name: 'qz-seo',
    transformIndexHtml(html) {
      if (!root) return html;
      const ld = {
        '@context': 'https://schema.org',
        '@type': 'VideoGame',
        name: 'QUEUE ZERO',
        url: `${root}/`,
        image: `${root}/og-default.jpg`,
        description: 'Incremental horror browser game: the last human moderator clears 100,000 flagged posts before 6 AM while mimics slip into the queue.',
        genre: ['Incremental', 'Horror', 'Puzzle'],
        gamePlatform: ['Web browser', 'Desktop', 'Mobile'],
        applicationCategory: 'Game',
        operatingSystem: 'Any',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      };
      return html
        .replace('content="/og-default.jpg"', `content="${root}/og-default.jpg"`)
        .replace(
          '</head>',
          `    <link rel="canonical" href="${root}/" />
    <meta property="og:url" content="${root}/" />
    <meta name="twitter:image" content="${root}/og-default.jpg" />
    <script type="application/ld+json">${JSON.stringify(ld)}</script>
  </head>`,
        );
    },
    generateBundle() {
      const robots = ['User-agent: *', 'Allow: /', 'Disallow: /api/', ...(root ? [`Sitemap: ${root}/sitemap.xml`] : [])].join('\n');
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `${robots}\n` });
      if (root) {
        const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${root}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url></urlset>\n`;
        this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap });
      }
    },
  };
}

/** Portal flavours. "portal" is the ad-free build (itch.io); the others bundle one portal's ad SDK. */
const PORTAL_SDKS = ['crazygames', 'poki', 'gamedistribution'] as const;

/**
 * ads.txt authorises Google to sell ads on the site. Without it AdSense withholds most demand, so it
 * is generated from VITE_ADSENSE_CLIENT (ca-pub-…) whenever the web build ships with ads.
 */
function adsTxt(client: string | undefined): Plugin {
  return {
    name: 'qz-ads-txt',
    generateBundle() {
      if (!client) return;
      const pub = client.replace(/^ca-/, '');
      this.emitFile({ type: 'asset', fileName: 'ads.txt', source: `google.com, ${pub}, DIRECT, f08c47fec0942fa0
` });
    },
  };
}

export default defineConfig(({ mode }) => {
  const sdk = (PORTAL_SDKS as readonly string[]).includes(mode) ? mode : null;
  const portal = mode === 'portal' || sdk !== null;
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const adsense = !portal && env.VITE_ADSENSE_CLIENT ? env.VITE_ADSENSE_CLIENT : undefined;
  const ads = sdk ?? (adsense ? 'adsense' : 'none');

  const plugins: PluginOption[] = [react(), seo(portal ? undefined : env.VITE_SITE_URL), adsTxt(adsense)];
  if (!portal) {
    plugins.push(
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: null,
        includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
        manifest: {
          id: '/',
          name: 'QUEUE ZERO',
          short_name: 'QUEUE ZERO',
          description:
            'You are the last human content moderator on a dying social network. Clear 100,000 flagged posts before 6:00 AM — and don’t let the mimics through.',
          theme_color: '#07090D',
          background_color: '#07090D',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          categories: ['games', 'entertainment'],
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // Only the latin subsets of the variable fonts are precached; other subsets load on demand.
          globPatterns: ['**/*.{js,css,html,svg,webp,avif}', 'icons/*.png', 'assets/*-latin-wght-normal-*.woff2', 'assets/chakra-petch-latin-*-normal-*.woff2'],
          globIgnores: ['**/og-*', 'bg/*-1920.*'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/s\//, /^\/metrics/],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          runtimeCaching: [
            {
              urlPattern: ({ url }) => url.pathname.startsWith('/bg/'),
              handler: 'CacheFirst',
              options: { cacheName: 'qz-backgrounds', expiration: { maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 * 30 } },
            },
            {
              urlPattern: ({ url }) => url.pathname.startsWith('/api/v1/leaderboard'),
              handler: 'NetworkFirst',
              options: { cacheName: 'qz-leaderboard', networkTimeoutSeconds: 3, expiration: { maxEntries: 16, maxAgeSeconds: 300 } },
            },
          ],
        },
      }),
    );
  }

  return {
    base: portal ? './' : '/',
    plugins,
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      __PORTAL__: JSON.stringify(portal),
      __ADS__: JSON.stringify(ads),
    },
    build: {
      target: 'es2022',
      cssCodeSplit: true,
      assetsInlineLimit: 4096,
      chunkSizeWarningLimit: 400,
      reportCompressedSize: true,
    },
    server: {
      port: 5173,
      proxy: {
        '/api': { target: process.env.QZ_DEV_API ?? 'http://localhost:8000', changeOrigin: true, ws: true },
        '/s/': { target: process.env.QZ_DEV_API ?? 'http://localhost:8000', changeOrigin: true },
      },
    },
    preview: { port: 4173 },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
      testTimeout: 60_000,
    },
  };
});
