import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

const DAY = 24 * 60 * 60

// The stylesheet doesn't hold up the first paint: the loading screen (styled
// inline) covers the page until the app is ready, so the site's CSS loads
// alongside instead of before it.
function asyncStyles() {
  return {
    name: 'dinoweb-async-styles',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        return html.replace(/<link rel="stylesheet"( crossorigin)? href="([^"]+\.css)">/g, (_, crossorigin = '', href) =>
          `<link rel="preload" as="style"${crossorigin} href="${href}" onload="this.onload=null;this.rel='stylesheet'"><noscript><link rel="stylesheet"${crossorigin} href="${href}"></noscript>`)
      },
    },
  }
}

// The maintenance lock (scripts/maintenance.sh): a build with
// VITE_MAINTENANCE=on holds every visitor on the loading screen, which says
// the site is under maintenance (and VITE_MAINTENANCE_NOTE, if set); the app
// never starts. Only the deploy sets it, from the repository variable.
const maintenance = process.env.VITE_MAINTENANCE === 'on'
const maintenanceNote = (process.env.VITE_MAINTENANCE_NOTE ?? '').trim()

function maintenanceLock() {
  return {
    name: 'dinoweb-maintenance-lock',
    transformIndexHtml(html) {
      return html.replace('/*MAINTENANCE*/null', JSON.stringify(maintenance ? { note: maintenanceNote } : null).replace(/</g, '\\u003c'))
    },
  }
}

export default defineConfig({
  base: '/DinoWeb/',
  define: { __MAINTENANCE__: JSON.stringify(maintenance) },
  plugins: [
    react(),
    asyncStyles(),
    maintenanceLock(),
    VitePWA({
      // New builds activate on their own. public/legacy-upgrade.js additionally
      // reloads tabs still showing the pre-redesign shell, whose own code only
      // knows how to prompt.
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['dino-icon.png', 'favicon.svg'],
      manifest: {
        name: 'DinoWeb — John Jessienel Arquesola',
        short_name: 'DinoWeb',
        description: 'Portfolio of John Jessienel Arquesola, full-stack developer.',
        theme_color: '#818388',
        background_color: '#818388',
        display: 'standalone',
        start_url: '/DinoWeb/',
        scope: '/DinoWeb/',
        icons: [
          { src: '/DinoWeb/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/DinoWeb/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        importScripts: ['legacy-upgrade.js'],
        // Precache only the shell: markup, code and styles (the type is the
        // device's own font). Images and video are cached at runtime instead,
        // so an update never re-downloads the whole site.
        globPatterns: ['**/*.{html,webmanifest,js,css}'],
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
    // (Icons as files, not text inside the code: inlined, the skill icons
    // were a quarter of the code the first screen waits for.)
    assetsInlineLimit: file => (file.endsWith('.svg') ? false : undefined),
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
