import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import packageJson from './package.json'
import { existsSync, readFileSync } from 'node:fs'

const updatedAt = new Date().toISOString()
const buildInfo = {
  version: packageJson.version,
  build: updatedAt.replace(/\D/g, ''),
  updatedAt,
}
const changelog = existsSync('CHANGELOG.md') ? readFileSync('CHANGELOG.md', 'utf8') : ''

export default defineConfig(({ mode }) => ({
  build: {
    outDir: mode === 'android' ? 'dist-android' : 'dist'
  },
  define: {
    __APP_INFO__: JSON.stringify(buildInfo),
    __CHANGELOG__: JSON.stringify(changelog),
  },
  plugins: [
    react(),
    {
      name: 'app-version',
      transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'app-build', content: buildInfo.build } }],
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(buildInfo) })
      },
    },
    mode === 'android' && {
      name: 'android-viewport',
      // Let Capacitor place the WebView inside the system bars and display cutouts.
      transformIndexHtml: (html) => html.replace('viewport-fit=cover, ', '')
    },
    VitePWA({
      disable: mode === 'android',
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      injectRegister: false,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html}'],
        globIgnores: ['**/version.json'],
      },
      includeAssets: ['sunrise-180.png', 'grain.svg', 'ledger-notes.svg', 'ledger-savings.svg'],
      manifest: {
        name: '记账本',
        short_name: '记账本',
        description: '个人离线记账本',
        theme_color: '#f8f4ee',
        background_color: '#f8f4ee',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/sunrise-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/sunrise-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/sunrise-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ]
      }
    })
  ]
}))
