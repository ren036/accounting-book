import { useRef, type MouseEvent, type PointerEvent } from 'react'

export function useHorizontalSwipe(onSwipe: (direction: 'left' | 'right') => void) {
  const start = useRef<{ id: number; x: number; y: number } | null>(null)
  const swiped = useRef(false)
  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      const { clientX: x, clientY: y, pointerId: id } = event
      swiped.current = false
      // Leave edge gestures and events from portalled dialogs to the browser.
      start.current = event.isPrimary && event.button === 0 && x > 24 && x < window.innerWidth - 24
        && event.currentTarget.contains(event.target as Node) ? { id, x, y } : null
    },
    onPointerCancel() { start.current = null },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const point = start.current
      if (point && Math.abs(event.clientY - point.y) > 16 && Math.abs(event.clientX - point.x) < 24) start.current = null
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const point = start.current
      start.current = null
      if (!point || point.id !== event.pointerId) return
      const dx = event.clientX - point.x
      if (Math.abs(dx) < 44 || Math.abs(dx) < 1.6 * Math.abs(event.clientY - point.y)) return
      swiped.current = true
      onSwipe(dx < 0 ? 'left' : 'right')
    },
    onClickCapture(event: MouseEvent<HTMLElement>) {
      if (swiped.current && event.detail > 0) {
        event.preventDefault()
        event.stopPropagation()
      }
      swiped.current = false
    },
  }
}
