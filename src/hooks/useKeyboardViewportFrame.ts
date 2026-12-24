import { useEffect, useState, useSyncExternalStore } from 'react'
import { useDynamicViewport } from 'use-dynamic-viewport'

// Small viewport changes from browser chrome or rounding aren't a keyboard.
const MIN_KEYBOARD_HEIGHT = 120

function subscribeToFocus(onChange: () => void) {
  document.addEventListener('focusin', onChange)
  document.addEventListener('focusout', onChange)
  return () => {
    document.removeEventListener('focusin', onChange)
    document.removeEventListener('focusout', onChange)
  }
}

function hasInputFocus() {
  return document.activeElement?.matches(
    'input:not([type="radio"], [type="checkbox"], [readonly]), textarea:not([readonly]), [contenteditable="true"]',
  ) ?? false
}

export function useKeyboardViewportFrame() {
  const { viewportHeight, keyboardHeight } = useDynamicViewport()
  const inputFocused = useSyncExternalStore(subscribeToFocus, hasInputFocus)
  const isKeyboardOpen = inputFocused && keyboardHeight >= MIN_KEYBOARD_HEIGHT
  const [viewportTop, setViewportTop] = useState(0)
  // Ignore elastic scrolling. Only keyboard panning should move the fixed frame.
  const offsetTop = isKeyboardOpen ? Math.min(keyboardHeight, Math.max(0, viewportTop)) : 0

  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return

    let animationFrame = 0

    function scheduleSync() {
      cancelAnimationFrame(animationFrame)
      animationFrame = requestAnimationFrame(() => {
        setViewportTop(viewport?.offsetTop ?? 0)
      })
    }

    scheduleSync()
    viewport.addEventListener('resize', scheduleSync)
    viewport.addEventListener('scroll', scheduleSync)

    return () => {
      cancelAnimationFrame(animationFrame)
      viewport.removeEventListener('resize', scheduleSync)
      viewport.removeEventListener('scroll', scheduleSync)
    }
  }, [])

  return { viewportHeight, isKeyboardOpen, offsetTop }
}
