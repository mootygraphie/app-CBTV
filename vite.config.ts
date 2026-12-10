import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: { globPatterns: ['**/*.{js,css,html,png,jpg,svg,woff2}'] },
      manifest: {
        name: 'ComeBack TV',
        short_name: 'CBTV',
        description: 'Les lives, les vidéos et la commu de la ComeBack TV',
        lang: 'fr',
        start_url: '/',
        display: 'standalone',
        background_color: '#06070f',
        theme_color: '#06070f',
        icons: [
          { src: '/img/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/img/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/img/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
