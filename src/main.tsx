import { createRoot } from 'react-dom/client'
import { MantineProvider, localStorageColorSchemeManager } from '@mantine/core'
import { ModalsProvider } from '@mantine/modals'
import { Notifications } from '@mantine/notifications'
import '@mantine/core/styles.css'
import '@mantine/notifications/styles.css'
import { App } from './App'
import { bookTheme, syncThemeColor } from './theme'
import './styles.css'
import './journal.css'

const colorSchemeManager = localStorageColorSchemeManager({
  key: 'accounting-book-color-scheme',
})

function applyStyles(link: HTMLLinkElement) {
  if (link.rel === 'stylesheet' && link.sheet) return
  return new Promise<void>((resolve, reject) => {
    link.onload = () => { if (link.sheet) resolve() }
    link.onerror = () => {
      // WebKit can reuse a failed preload even after location.reload().
      link.onerror = () => reject(new Error('应用样式加载失败'))
      const retry = new URL(link.href)
      retry.searchParams.set('retry', String(Date.now()))
      link.href = retry.href
    }
    if (link.rel !== 'stylesheet') link.rel = 'stylesheet'
  })
}

async function mount() {
  const styles = Array.from(document.querySelectorAll<HTMLLinkElement>('link[data-app-style]'))
  if (styles.length) {
    // Give the inline screen a frame before WebKit starts waiting for the application CSS.
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    await Promise.all(styles.map(applyStyles))
  }
  syncThemeColor()
  new MutationObserver(syncThemeColor).observe(document.documentElement, {
    attributeFilter: ['data-mantine-color-scheme', 'data-palette'],
  })
  createRoot(document.getElementById('root')!).render(
    <MantineProvider theme={bookTheme} defaultColorScheme="light" colorSchemeManager={colorSchemeManager}>
      <ModalsProvider>
        <Notifications position="top-center" />
        <App />
      </ModalsProvider>
    </MantineProvider>,
  )
}

// On failure leave the self-contained launch screen and manual retry button intact.
void mount().catch(error => console.error(error))
