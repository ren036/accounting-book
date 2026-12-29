import { ActionIcon, Box, Button, Divider, Group, Paper, Stack, Text } from '@mantine/core'
import { CategoryEmoji } from '../components/CategoryEmoji'
import type { Transaction } from '../domain/transaction'
import { getTransactionNoteDisplay } from '../domain/transaction'
import { formatMoney } from '../lib/money'
import { Trash2 } from 'lucide-react'
import { PageHeading } from '../ui/layout'
import { useAsyncAction } from '../hooks/useAsyncAction'

type TransactionDetailPageProps = {
  transaction: Transaction
  onBack: () => void
  onDelete: () => Promise<void>
  onEdit: () => void
  onRepeat: () => void
}

export function TransactionDetailPage({ transaction, onBack, onDelete, onEdit, onRepeat }: TransactionDetailPageProps) {
  const { busy, run } = useAsyncAction()
  const isIncome = transaction.type === 'income'
  const note = getTransactionNoteDisplay(transaction.note)
  const amount = `${isIncome ? '+' : '-'}${formatMoney(transaction.amount)}`

  return (
    <Box component="section" className="journal-page">
      <PageHeading title="账单详情" onBack={onBack}>
        <ActionIcon disabled={busy} color="red" variant="subtle" size="lg" aria-label="删除账单" onClick={() => void run(onDelete)}>
          <Trash2 size={21} />
        </ActionIcon>
      </PageHeading>

      <Paper className="journal-receipt" component="article" p="lg" mt="md">
        <Stack gap="xl">
          <Stack align="center" gap={6} py="sm">
            <Group gap="xs">
              <CategoryEmoji category={transaction.category} />
              {transaction.category}
            </Group>
            <Text className="printed-amount" style={{ '--digits': amount.length }} c={isIncome ? 'teal.7' : 'red.6'}>
              {amount}
            </Text>
            <Text size="sm" c="dimmed">{isIncome ? '收入' : '支出'}</Text>
          </Stack>

          <Stack component="dl" gap={0} m={0}>
            <DetailRow label="日期" value={transaction.occurredAt.slice(0, 10)} />
            <DetailRow label="备注" value={note ?? '无备注'} />
            {!isIncome && <DetailRow label="日常消费" value={transaction.includeInBudget !== false ? '计入' : '不计入（非日常支出）'} />}
          </Stack>

          <Group grow gap="sm">
            <Button type="button" disabled={busy} variant="light" onClick={onRepeat}>再记一笔</Button>
            <Button type="button" disabled={busy} onClick={onEdit}>编辑</Button>
          </Group>
        </Stack>
      </Paper>
    </Box>
  )
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <>
      <Divider variant="dashed" />
      <Group justify="space-between" gap="xl" py="md" wrap="nowrap">
        <Text component="dt" c="dimmed" style={{ flexShrink: 0 }}>{label}</Text>
        <Text component="dd" style={{ overflowWrap: 'anywhere' }} ta="right" m={0}>{value}</Text>
      </Group>
    </>
  )
}
