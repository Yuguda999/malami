import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// malami PWA frontend. Talks to the backend API at VITE_API_BASE (default :8000).
// Fully separate server from the backend; CORS is handled backend-side.
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'malami — Hausa Study Buddy',
        short_name: 'malami',
        description: 'Offline Hausa tutor for Northern Nigerian students. Runs on-device.',
        lang: 'ha',
        theme_color: '#0f1720',
        background_color: '#0f1720',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Cache the app shell so the UI opens with no internet. API calls hit local Ollama.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
      },
      devOptions: { enabled: false },
    }),
  ],
  // Same-origin API by default: the app fetches '/api/...' (relative). In classroom mode
  // the backend serves both app + API on one origin, so this "just works" on a phone.
  // In dev, the app is on :5173 while the backend is on :8000, so proxy /api there.
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:8000' },
  },
  // Don't let esbuild's dev pre-bundling touch transformers.js: it mangles the model-class
  // registration and surfaces as "Unsupported model type: whisper" at runtime.
  optimizeDeps: { exclude: ['@xenova/transformers'] },
})
