import path from "path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { inspectAttr } from 'kimi-plugin-inspect-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '/',
  plugins: [
    inspectAttr(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png'],
      manifest: {
        id: '/',
        name: '萌宠旅行大师',
        short_name: '萌宠旅行',
        description: '从自己的小家出发，带着萌宠规划旅程、收藏风景并漫游城市。',
        lang: 'zh-CN',
        categories: ['travel', 'lifestyle', 'education'],
        theme_color: '#385c4c',
        background_color: '#e9eadb',
        display: 'standalone',
        orientation: 'any',
        scope: '/',
        start_url: '/',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        maximumFileSizeToCacheInBytes: 25 * 1024 * 1024,
        globPatterns: [
          '**/*.{js,css,html,wasm,woff2}',
          'icons/*.png',
          'models/*.{glb,png}',
          'models/furniture/{nobita-residence,world-globe,central-fountain}.glb',
          'models/nature/{broadleaf-tree,meadow-grass,garden-plants,lake-shore,grand-lake-shore}.glb',
          'models/landmarks/beijing/*.glb',
          'assets/cabin/*.{mjs,json,gz}',
          'assets/mirror/*.{mjs,json,gz}',
        ],
        globIgnores: ['**/README.md', '**/receipt.json'],
        runtimeCaching: [
          {
            urlPattern: ({ request, sameOrigin }) => sameOrigin && /\.(?:glb|png|webp|bin|gz)$/i.test(new URL(request.url).pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'city-assets-v1',
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 30, purgeOnQuotaError: true },
            },
          },
        ],
      },
    }),
  ],
  server: { port: 3000 },
  preview: { port: 4173 },
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: {
          'scene-engine': ['three'],
          'react-vendor': ['react', 'react-dom', 'react-router'],
          'cloud-data': ['@supabase/supabase-js'],
          'local-data': ['sql.js', 'idb'],
        },
      },
    },
  },
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
})
