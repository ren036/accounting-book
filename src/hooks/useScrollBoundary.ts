import { useEffect } from 'react'

function verticalScroller(path: EventTarget[]) {
  for (const element of path) {
    if (!(element instanceof HTMLElement) || element.scrollHeight <= element.clientHeight) continue
    const { overflowY } = getComputedStyle(element)
    if (overflowY === 'auto' || overflowY === 'scroll') return element
  }
}

// Older WebViews ignore overscroll-behavior. Include drawers mounted outside #root.
export function useScrollBoundary() {
  useEffect(() => {
    if (window.CSS?.supports?.('overscroll-behavior-y', 'none')) return

    let previous: Touch | undefined
    function start(event: TouchEvent) {
      previous = event.touches.length === 1 ? event.touches[0] : undefined
    }

    function move(event: TouchEvent) {
      if (!previous || event.touches.length !== 1 || !event.cancelable) return
      const touch = event.touches[0]
      const dx = touch.clientX - previous.clientX
      const dy = touch.clientY - previous.clientY
      previous = touch
      if (Math.abs(dy) <= Math.abs(dx)) return

      const scroller = verticalScroller(event.composedPath())
      if (scroller) {
        const { scrollTop, clientHeight, scrollHeight } = scroller
        // scrollTop can be fractional, while the two heights are rounded.
        const atBottom = scrollTop + clientHeight >= scrollHeight - 0.5
        if (dy > 0 ? scrollTop > 0 : !atBottom) return
      }
      event.preventDefault()
    }

    document.addEventListener('touchstart', start, { passive: true })
    document.addEventListener('touchmove', move, { passive: false })
    return () => {
      document.removeEventListener('touchstart', start)
      document.removeEventListener('touchmove', move)
    }
  }, [])
}
