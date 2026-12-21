import { Box, Stack, Text } from '@mantine/core'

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
      <Text className="metric-value" data-compact={compact} style={{ '--digits': Math.max(6, value.length) }} fw={700} c={color}>{value}</Text>
    </Stack>
  )
}
