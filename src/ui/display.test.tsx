// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { RollingAmount } from './display'

it('animates only changed visible amounts and cancels the roll on masking', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  let reduced = false
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: !reduced && query.includes('no-preference') }))
  const container = document.createElement('div')
  const root = createRoot(container)
  const render = (value: string, hidden = false) => act(async () => {
    root.render(<RollingAmount value={value} hidden={hidden} />)
  })
  try {
    await render('1.00')
    const cancel = vi.fn()
    const animate = vi.fn(() => ({ cancel }))
    Object.assign(container.firstElementChild!, { animate })
    await render('1.00')
    expect(animate).not.toHaveBeenCalled()
    await render('2.00')
    expect(animate).toHaveBeenCalledOnce()
    await render('******', true)
    expect(cancel).toHaveBeenCalledOnce()
    expect(container.textContent).toBe('******')
    await render('3.00')
    reduced = true
    await render('4.00')
    expect(animate).toHaveBeenCalledOnce()
    expect(container.textContent).toBe('4.00')
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  }
})
