import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import packageJson from './package.json'

export default defineConfig(({ mode }) => ({
  build: {
    outDir: mode === 'android' ? 'dist-android' : 'dist'
  },
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
    __APP_BUILD_TIME__: JSON.stringify(new Date().toISOString())
  },
  plugins: [
    react(),
    mode === 'android' && {
      name: 'android-viewport',
      // Let Capacitor place the WebView inside the system bars and display cutouts.
      transformIndexHtml: (html) => html.replace('viewport-fit=cover, ', '')
    },
    VitePWA({
      disable: mode === 'android',
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'grain.svg', 'ledger-notes.svg', 'ledger-savings.svg'],
      manifest: {
        name: '记账本',
        short_name: '记账本',
        description: '个人离线记账本',
        theme_color: '#f8f4ee',
        background_color: '#f8f4ee',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ]
}))
