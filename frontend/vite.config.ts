/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { defineConfig, type PluginOption } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/**
 * Two build flavours:
 *  - default ("web"): served from the site root behind Nginx, installable PWA, talks to the FastAPI backend.
 *  - "portal": relative asset paths and no service worker, so the dist/ folder can be zipped and uploaded
 *    to itch.io / CrazyGames / Poki / Game Jolt (they serve games from sub-paths inside iframes).
 */
export default defineConfig(({ mode }) => {
  const portal = mode === 'portal';

  const plugins: PluginOption[] = [react()];
  if (!portal) {
    plugins.push(
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: null,
        includeAssets: ['favicon.svg', 'robots.txt', 'icons/apple-touch-icon.png'],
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
