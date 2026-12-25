import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import packageJson from './package.json'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const updatedAt = new Date().toISOString()
const buildInfo = {
  version: packageJson.version,
  build: updatedAt.replace(/\D/g, ''),
  updatedAt,
}
const changelog = existsSync('CHANGELOG.md') ? readFileSync('CHANGELOG.md', 'utf8') : ''

function launchImages() {
  return readdirSync('public/launch').filter(file => file.endsWith('.png')).map(file => {
    const match = /^(\d+)x(\d+)@(\d)x\.png$/.exec(file)
    if (!match) throw new Error('无法识别启动图尺寸 ' + file)
    const [, width, height, scale] = match
    return {
      tag: 'link',
      injectTo: 'head' as const,
      attrs: {
        rel: 'apple-touch-startup-image',
        href: '/launch/' + file,
        media: `screen and (device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${scale}) and (orientation: portrait)`,
      },
    }
  })
}

export default defineConfig(({ mode }) => ({
  build: {
    outDir: mode === 'android' ? 'dist-android' : 'dist',
    // Keep large dependencies independent of the build number in the app entry.
    rollupOptions: {
      output: {
        manualChunks: {
          // Mantine and Recharts share clsx. Keep it here so charts stay lazy.
          framework: ['react', 'react-dom/client', 'react-router-dom', 'clsx'],
          storage: ['dexie'],
          spreadsheet: ['xlsx'],
          charts: ['recharts'],
        },
      },
    },
  },
  define: {
    __APP_INFO__: JSON.stringify(buildInfo),
    __CHANGELOG__: JSON.stringify(changelog),
  },
  plugins: [
    react(),
    {
      name: 'app-startup',
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          const palette = readFileSync('src/palettes.css', 'utf8')
          const icon = readFileSync('public/icon.svg', 'base64')
          // WebKit may block first paint even for media="print". Preload while the startup screen paints.
          return {
            html: html.replace(/<link rel="stylesheet"/g,
              `<link rel="preload" as="style" data-app-style onload="this.onload=null;this.rel='stylesheet'"`),
            tags: [
              { tag: 'style', injectTo: 'head', children: `${palette}\n:root{--boot-icon:url("data:image/svg+xml;base64,${icon}")}` },
              ...(mode === 'android' ? [] : launchImages()),
            ],
          }
        },
      },
    },
    {
      name: 'app-version',
      // Keep timestamps and release notes out of the shared JS dependency graph.
      transformIndexHtml: () => [
        { tag: 'meta', attrs: { name: 'app-build', content: buildInfo.build } },
        {
          tag: 'script', attrs: { id: 'release-info', type: 'application/json' }, injectTo: 'body',
          children: JSON.stringify({ buildInfo, changelog }).replaceAll('<', '\\u003c'),
        },
      ],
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
