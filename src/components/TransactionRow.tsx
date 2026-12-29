import type { Transaction } from '../domain/transaction'
import { getTransactionNoteDisplay } from '../domain/transaction'
import { formatMoney } from '../lib/money'
import { CategoryEmoji, getCategoryTileBackground, getCategoryVisual } from './CategoryEmoji'
import { Badge, Center, Group, Stack, Text, UnstyledButton, useComputedColorScheme } from '@mantine/core'
import { CheckCircle2, Circle } from 'lucide-react'
import { useHorizontalSwipe } from '../hooks/useHorizontalSwipe'
import { useDeleteTransaction } from '../hooks/useDeleteTransaction'
import { useLedgerNavigation } from '../hooks/useLedgerNavigation'
import { useAsyncAction } from '../hooks/useAsyncAction'
import { transactionPath } from '../routes/ledgerPaths'

type TransactionRowProps = {
  transaction: Transaction
  onOpen: (id: string) => void
  selected?: boolean
  revealed: boolean
  onReveal: (id: string | null) => void
}

export function TransactionRow({ transaction, onOpen, selected, revealed, onReveal }: TransactionRowProps) {
  const swipe = useHorizontalSwipe(direction => onReveal(direction === 'left' ? transaction.id : null))
  const note = getTransactionNoteDisplay(transaction.note)
  const isIncome = transaction.type === 'income'
  const isExcludedFromBudget = !isIncome && transaction.includeInBudget === false
  const categoryVisual = getCategoryVisual(transaction.category)
  const colorScheme = useComputedColorScheme('light')

  return (
    <div className="transaction-line" {...(selected === undefined ? swipe : {})} data-revealed={revealed}>
      <UnstyledButton
        component="button"
        type="button"
        className="transaction-row"
        data-type={transaction.type}
        bg={isExcludedFromBudget ? 'var(--excluded-bg, var(--mantine-color-yellow-light))' : undefined}
        aria-pressed={selected}
        onClick={() => revealed ? onReveal(null) : onOpen(transaction.id)}
      >
        <Group justify="space-between" gap="sm" wrap="nowrap">
          <Group gap="sm" wrap="nowrap" miw={0} pl='xs'>
            {selected !== undefined && (selected ? <CheckCircle2 className="selection-icon" size={19} /> : <Circle className="selection-icon" size={19} />)}
            <Center className="row-category" w={34} h={34} style={{ flexShrink: 0, borderRadius: '50%', background: `var(--category-bg, ${getCategoryTileBackground(categoryVisual, colorScheme)})` }}>
              <CategoryEmoji category={transaction.category} size={18} />
            </Center>
            <Stack gap={1} miw={0}>
              <Group gap={6} wrap="nowrap">
                <Text size="sm" fw={650} truncate>{transaction.category}</Text>
                {isExcludedFromBudget && <Badge color="yellow" variant="light" size="xs" radius="sm">非日常</Badge>}
              </Group>
              {note && <Text size="xs" c="dimmed" truncate>{note}</Text>}
            </Stack>
          </Group>
          <Text pr='xs' size="sm" fw={500} c={isIncome ? 'teal.7' : undefined} style={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
            {isIncome ? '+' : '-'}{formatMoney(transaction.amount)}
          </Text>
        </Group>
      </UnstyledButton>
      {revealed && <RowActions id={transaction.id} close={() => onReveal(null)} />}
    </div>
  )
}

function RowActions({ id, close }: { id: string; close: () => void }) {
  const { open } = useLedgerNavigation()
  const remove = useDeleteTransaction()
  const { busy, run } = useAsyncAction()
  return <div className="row-actions">
    <button type="button" disabled={busy} onClick={() => { close(); open(transactionPath(id, true)) }}>编辑</button>
    <button type="button" disabled={busy} onClick={() => void run(async () => { await remove(id); close() })}>删除</button>
  </div>
}
