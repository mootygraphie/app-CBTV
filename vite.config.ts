import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import type { Plugin } from 'vite'

// Téléphone : tous les textes un peu plus petits (environ -14 %), calculé à partir de styles.css
// à chaque build. Les champs de saisie gardent leur taille (en dessous de 16 px, iOS zoome au focus).
function mobileType(): Plugin {
  const scale = (px: number) => (px <= 10.5 ? null : Math.max(10.5, Math.round(px * (px >= 20 ? 0.82 : 0.86) * 2) / 2))
  return {
    name: 'cbtv-mobile-type',
    enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('/src/styles.css')) return
      const out: string[] = []
      const visit = (css: string, mobileOnly: boolean) => {
        let i = 0
        while (i < css.length) {
          const open = css.indexOf('{', i)
          if (open < 0) break
          const head = css.slice(i, open).replace(/\/\*[\s\S]*?\*\//g, '').trim()
          // bloc équilibré
          let d = 1, j = open + 1
          while (j < css.length && d) { if (css[j] === '{') d++; else if (css[j] === '}') d--; j++ }
          const body = css.slice(open + 1, j - 1)
          if (head.startsWith('@media')) { if (/max-width/.test(head) && !/min-width/.test(head)) visit(body, true) }
          else if (!head.startsWith('@') && !/\b(input|textarea|select)\b|\.hbtns|\.arace/.test(head)) {
            const m = body.match(/(?:^|;)\s*font-size:\s*([\d.]+)px/) || body.match(/(?:^|;)\s*font:[^;]*?\b([\d.]+)px/)
            const v = m ? scale(parseFloat(m[1])) : null
            if (v) out.push(`${head}{font-size:${v}px}`)
          }
          i = j
        }
        return mobileOnly
      }
      visit(code, false)
      return code + `\n@media (max-width:767px){${out.join('')}}\n`
    },
  }
}

export default defineConfig({
  plugins: [
    mobileType(),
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
