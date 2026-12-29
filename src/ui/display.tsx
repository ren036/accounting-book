import { Box, Stack, Text } from '@mantine/core'
import { useLayoutEffect, useRef } from 'react'
import { usePageMemory } from '../context/PageStateContext'

// Keep the previous display value across navigation to the transaction editor.
// Only the final text ever enters the DOM, including when masking amounts.
export function RollingAmount({ value, slot, hidden = false }: { value: string; slot?: string; hidden?: boolean }) {
  const memory = usePageMemory()
  const previous = useRef<string | undefined>(undefined)
  const element = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const key = slot && 'amount:' + slot
    const last = key && memory ? memory.get(key) : previous.current
    previous.current = hidden ? undefined : value
    if (key) memory?.set(key, previous.current)
    if (hidden || !last || value === last || !window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) return
    const roll = element.current?.animate?.([
      { transform: 'translateY(45%)', opacity: 0 },
      { transform: 'translateY(0)', opacity: 1 },
    ], { duration: 220, easing: 'ease-out' })
    return () => roll?.cancel()
  }, [value, slot, hidden, memory])
  return <span ref={element} className="rolling-amount">{value}</span>
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <Box className="page-empty" ta="center" c="dimmed">
      <img src="/ledger-notes.svg" alt="" width={142} />
      {children}
    </Box>
  )
}

/** 结余的正负配色：非负为绿、为负为红，与收入/支出的语义保持一致 */
export function balanceColor(balance: number) {
  return balance >= 0 ? 'teal.7' : 'red.6'
}

export function SummaryMetric({
  label,
  value,
  color,
  compact = false,
}: {
  label: string
  value: string
  color?: string
  compact?: boolean
}) {
  return (
    <Stack className="summary-metric" data-long={value.length > 8} gap={3} ta="center">
      <Text size="xs" c="dimmed">{label}</Text>
      <Text className="metric-value" data-compact={compact} style={{ '--digits': Math.max(6, value.length) }} fw={700} c={color}><RollingAmount value={value} /></Text>
    </Stack>
  )
}
