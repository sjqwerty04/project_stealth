import { execSync } from 'node:child_process'
import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { iosDefines } from './src/lib/iosBuild'

function selectsSha() {
  const fromVercel = process.env.VERCEL_GIT_COMMIT_SHA
  if (fromVercel) return fromVercel
  try {
    return execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim()
  } catch {
    return 'unknown'
  }
}

const SELECTS_SHA = selectsSha()

function rewriteCallRoute(req: { url?: string }) {
  const [pathname, query] = (req.url ?? '').split('?')
  if (pathname === '/call' || pathname === '/call/') {
    req.url = query ? `/call/index.html?${query}` : '/call/index.html'
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  resolve: mode === 'ios'
    ? { alias: { 'virtual:pwa-register/react': path.resolve('src/lib/pwaRegisterStub.ts') } }
    : undefined,
  define: {
    'import.meta.env.VITE_SELECTS_SHA': JSON.stringify(SELECTS_SHA),
    ...(mode === 'ios' ? iosDefines() : {}),
  },
  server: {
    proxy: {
      '/api': {
        target: 'https://selects-film.vercel.app',
        changeOrigin: true,
      },
    },
  },
  plugins: [
    {
      name: 'call-route',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          rewriteCallRoute(req)
          next()
        })
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, _res, next) => {
          rewriteCallRoute(req)
          next()
        })
      },
    },
    {
      name: 'selects-sha-html',
      transformIndexHtml(html) {
        return html.replaceAll('__SELECTS_SHA__', SELECTS_SHA)
      },
    },
    react(),
    tailwindcss(),
    ...(mode === 'ios' ? [] : [VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', 'selects-logo.png'],
      manifest: {
        name: 'Selects',
        short_name: 'Selects',
        description: 'Your Personal Cinema Journal - Log movies, get AI recommendations',
        theme_color: '#0A0A0B',
        background_color: '#0A0A0B',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: 'apple-touch-icon.png',
            sizes: '180x180',
            type: 'image/png',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        navigateFallbackDenylist: [/^\/api\//, /^\/call(?:\/|$)/],
        skipWaiting: true, // Force service worker to update immediately
        clientsClaim: true, // Take control of all clients immediately
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/image\.tmdb\.org\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'tmdb-images',
              expiration: {
                maxEntries: 100,
                maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/api\.themoviedb\.org\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'tmdb-api',
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 60 * 60, // 1 hour
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    })]),
  ],
}))
