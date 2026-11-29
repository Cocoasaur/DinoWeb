import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

const DAY = 24 * 60 * 60

// The three Latin fonts are otherwise found only once the stylesheet has
// arrived (page → CSS → font): preload them from the page itself, so the
// first text is drawn in its own face sooner.
const FONTS = /(?:doto-latin-full|atkinson-hyperlegible-next-latin-wght|martian-mono-latin-wdth)-normal-[\w-]+\.woff2$/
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

function preloadFonts() {
  return {
    name: 'dinoweb-preload-fonts',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!bundle) return html
        return Object.keys(bundle).filter(file => FONTS.test(file)).map(file => ({
          tag: 'link',
          attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/DinoWeb/${file}`, crossorigin: '' },
          injectTo: 'head',
        }))
      },
    },
  }
}

export default defineConfig({
  base: '/DinoWeb/',
  plugins: [
    react(),
    preloadFonts(),
    asyncStyles(),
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
        theme_color: '#818388',
        background_color: '#818388',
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
          'assets/doto-latin-full-normal-*.woff2',
          'assets/atkinson-hyperlegible-next-latin-wght-normal-*.woff2',
          'assets/martian-mono-latin-wdth-normal-*.woff2',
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
