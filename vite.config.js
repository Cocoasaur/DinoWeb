import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

const DAY = 24 * 60 * 60

export default defineConfig({
  base: '/DinoWeb/',
  plugins: [
    react(),
    VitePWA({
      // New builds activate on their own. public/legacy-upgrade.js additionally
      // reloads tabs still showing the pre-redesign shell, whose own code only
      // knows how to prompt.
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['dino-icon.webp', 'favicon.svg'],
      manifest: {
        name: 'DinoWeb — John Jessienel Arquesola',
        short_name: 'DinoWeb',
        description: 'Portfolio of John Jessienel Arquesola, full-stack developer.',
        theme_color: '#f3f6fa',
        background_color: '#f3f6fa',
        display: 'standalone',
        start_url: '/DinoWeb/',
        scope: '/DinoWeb/',
        icons: [
          { src: '/DinoWeb/pwa-192x192.webp', sizes: '192x192', type: 'image/webp' },
          { src: '/DinoWeb/pwa-512x512.webp', sizes: '512x512', type: 'image/webp' },
        ],
      },
      workbox: {
        importScripts: ['legacy-upgrade.js'],
        // Precache only the shell: markup, code, styles and the Latin fonts.
        // Images, other font subsets and video are cached at runtime instead,
        // so an update never re-downloads the whole site.
        globPatterns: [
          '**/*.{html,webmanifest,js,css}',
          'assets/*-latin-wght-normal-*.woff2',
          'assets/instrument-serif-latin-400-italic-*.woff2',
        ],
        cleanupOutdatedCaches: true,
        navigateFallback: '/DinoWeb/index.html',
        runtimeCaching: [
          {
            urlPattern: /\.(?:avif|webp|svg|png|jpg|pdf)$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'dinoweb-v2-images',
              expiration: { maxEntries: 80, maxAgeSeconds: 30 * DAY, purgeOnQuotaError: true },
            },
          },
          {
            urlPattern: /\.woff2$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'dinoweb-v2-fonts',
              expiration: { maxEntries: 12, maxAgeSeconds: 180 * DAY },
            },
          },
          {
            // Video is never precached. Only complete (200) responses are
            // stored, then served to the player's Range requests from cache.
            // scripts/check-budgets.mjs caps every file this rule can match.
            urlPattern: /\.(?:webm|mp4)$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'dinoweb-v2-media',
              rangeRequests: true,
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 6, maxAgeSeconds: 30 * DAY, purgeOnQuotaError: true },
            },
          },
        ],
      },
    }),
  ],
  build: {
    target: 'es2020',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'vendor'
          if (/node_modules\/(gsap|@gsap)\//.test(id)) return 'motion'
        },
      },
    },
  },
})
