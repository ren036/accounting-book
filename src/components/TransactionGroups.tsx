import { useState } from 'react'
import { Box, Button, Group, Stack, Text } from '@mantine/core'
import { formatMoney, fromCents } from '../lib/money'
import type { DailyTransactionGroup } from '../domain/summary'
import { TransactionRow } from './TransactionRow'
import { usePageState } from '../context/PageStateContext'
import { useLocation } from 'react-router-dom'

export function TransactionGroups({
  groups,
  onOpen,
  hideDate,
  selected,
}: {
  groups: DailyTransactionGroup[]
  onOpen: (id: string) => void
  hideDate?: boolean
  selected?: Set<string>
}) {
  const { pathname } = useLocation()
  const [opened, setOpened] = useState<string | null>(null)
  const [visibleCount, setVisibleCount] = usePageState(`list-count:${pathname}`, 100)
  const total = groups.reduce((count, group) => count + group.transactions.length, 0)
  let remaining = visibleCount
  const visibleGroups = groups.flatMap((group) => {
    const transactions = group.transactions.slice(0, Math.max(remaining, 0))
    remaining -= transactions.length
    return transactions.length ? [{ ...group, transactions }] : []
  })
  return (
    <Stack gap="xs">
      {visibleGroups.map((group) => (
        <section key={group.date}>
          <Group gap="xs" px="xs" className="day-totals" aria-label={group.label + '小计'}>
            {!hideDate && <Text size="sm" c="dimmed" fw={600} mr="auto">{group.label}</Text>}
            <span>收 {formatMoney(fromCents(group.incomeCents))}</span>
            <span>支 {formatMoney(fromCents(group.expenseCents))}</span>
          </Group>
          <Box className="transaction-list">
            {group.transactions.map((transaction) => (
              <TransactionRow key={transaction.id} transaction={transaction} onOpen={onOpen}
                selected={selected?.has(transaction.id)} revealed={!selected && opened === transaction.id} onReveal={setOpened} />
            ))}
          </Box>
        </section>
      ))}
      {total > visibleCount && <Button variant="light" onClick={() => setVisibleCount((count) => count + 100)}>加载更多（还有 {total - visibleCount} 笔）</Button>}
    </Stack>
  )
}
