import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'SettleUp — Plan your next chapter',
        short_name: 'SettleUp',
        description: 'Practical moving and settling-in tools for a new place.',
        theme_color: '#f6f8fc',
        background_color: '#f6f8fc',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: ['**/maplibre-gl-*.js', '**/maplibre-gl-*.css'],
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  build: {
    // MapLibre is intentionally deferred until the map is mounted.
    chunkSizeWarningLimit: 1200,
  },
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api': 'http://127.0.0.1:3001',
    },
  },
});
