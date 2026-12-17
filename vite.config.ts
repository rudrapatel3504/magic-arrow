import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

const base = '/magic-arrow/'
export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      injectRegister: false,
      includeManifestIcons: false,
      registerType: 'prompt',
      manifest: {
        id: base,
        name: 'Arrow Spinner',
        short_name: 'Spinner',
        description: 'Press the red SPIN button to spin a double-headed arrow.',
        start_url: base,
        launch_handler: { client_mode: 'navigate-existing' },
        scope: base,
        display: 'fullscreen',
        display_override: ['fullscreen'],
        orientation: 'portrait',
        // Android can retain these native launch colors until the WebAPK updates.
        background_color: '#111111',
        theme_color: '#111111',
        prefer_related_applications: false,
        icons: [
          { src: 'icons/192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{html,js,css,svg,png}'],
        navigateFallback: base + 'index.html',
        clientsClaim: true,
        skipWaiting: false,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
