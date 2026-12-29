import { useState, type ReactNode } from 'react'
import { Button, Group, Modal, NativeSelect, Stack, Text } from '@mantine/core'
import { ListChecks } from 'lucide-react'
import { useAppData } from '../context/AppDataContext'
import { useCategories } from '../context/CategoryContext'
import type { DailyTransactionGroup } from '../domain/summary'
import type { Transaction } from '../domain/transaction'
import { summarizeSearchResults } from '../domain/transactionSearch'
import { useAsyncAction } from '../hooks/useAsyncAction'
import { changeTransactions, type BatchChange } from '../lib/db'
import { formatMoney } from '../lib/money'
import { showMessage } from '../ui/feedback'
import { TransactionGroups } from './TransactionGroups'

type Props = {
  groups: DailyTransactionGroup[]
  onOpen: (id: string) => void
  heading?: ReactNode
}

export function BatchTransactionGroups({ groups, onOpen, heading }: Props) {
  const [ids, setIds] = useState<Set<string> | null>(null)
  const rows = groups.flatMap(group => group.transactions)
  const selected = ids ? rows.filter(row => ids.has(row.id)) : []
  const all = selected.length === rows.length
  function toggle(id: string) {
    const next = new Set(ids)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setIds(next)
  }
  return <>
    <div className="batch-toolbar" data-active={!!ids} data-update-blocked={!!ids}>
      {ids ? <>
        <Group gap="xs" wrap="nowrap">
          <Text size="sm" fw={650} mr="auto">已选 {selected.length} 笔</Text>
          <Button size="compact-sm" variant="subtle" onClick={() => setIds(all ? new Set() : new Set(rows.map(row => row.id)))}>
            {all ? '取消全选' : `全选 ${rows.length} 笔`}
          </Button>
          <Button size="compact-sm" variant="subtle" color="gray" onClick={() => setIds(null)}>退出</Button>
        </Group>
        {selected.length > 0 && <BatchActions rows={selected} onDone={() => setIds(null)} />}
      </> : <Group gap="xs" wrap="nowrap">
        {heading ?? <Text size="sm" fw={650} mr="auto">共 {rows.length} 笔</Text>}
        <Button variant="light" size="compact-sm" leftSection={<ListChecks size={16} />} onClick={() => setIds(new Set())}>多选</Button>
      </Group>}
    </div>
    <TransactionGroups key={ids ? 'select' : 'browse'} groups={groups} selected={ids ?? undefined} onOpen={ids ? toggle : onOpen} />
  </>
}

const titles = { category: '更改分类', budget: '预算归属', delete: '批量删除' }

function BatchActions({ rows, onDone }: { rows: Transaction[]; onDone: () => void }) {
  const { mutateLedger } = useAppData()
  const { busy, run } = useAsyncAction()
  const [change, setChange] = useState<BatchChange | null>(null)
  const type = rows[0].type
  const names = useCategories()[type]
  const sameType = rows.every(row => row.type === type)
  const { income, expense } = summarizeSearchResults(rows)
  const totals = `收入 ${formatMoney(income)} · 支出 ${formatMoney(expense)}`
  const deleting = change?.action === 'delete'
  async function apply() {
    if (!change) return
    await mutateLedger(() => changeTransactions(rows, change), () => {
      showMessage(`已${deleting ? '删除' : '更新'} ${rows.length} 笔账单`)
      onDone()
    })
  }
  return <Stack gap={5} mt={4}>
    <Text size="xs" c="dimmed" aria-live="polite">{totals}</Text>
    <Group grow gap={6} wrap="nowrap">
      <Button size="compact-sm" variant="light" disabled={!sameType} onClick={() => setChange({ action: 'category', category: names[0] })}>改分类</Button>
      <Button size="compact-sm" variant="light" disabled={!sameType || type !== 'expense'}
        onClick={() => setChange({ action: 'budget', includeInBudget: !rows.every(row => row.includeInBudget) })}>预算归属</Button>
      <Button size="compact-sm" variant="light" color="red" onClick={() => setChange({ action: 'delete' })}>删除</Button>
    </Group>
    {!sameType && <Text size="xs" c="dimmed">改分类需选择同类收支，预算仅适用于支出。</Text>}
    <Modal opened={!!change} title={change && titles[change.action]} onClose={() => { if (!busy) setChange(null) }} centered>
      {change && <Stack gap="sm">
        <Text size="sm">共 {rows.length} 笔 · {totals}</Text>
        {change.action === 'category' && <NativeSelect label="新分类" disabled={busy} data={names} value={change.category}
          onChange={event => setChange({ action: 'category', category: event.currentTarget.value })} />}
        {change.action === 'budget' && <>
          <NativeSelect label="日常消费" disabled={busy} value={change.includeInBudget ? 'daily' : 'excluded'}
            data={[{ label: '计入日常消费和预算', value: 'daily' }, { label: '移出日常消费和预算', value: 'excluded' }]}
            onChange={event => setChange({ action: 'budget', includeInBudget: event.currentTarget.value === 'daily' })} />
          <Text size="xs" c="dimmed">调整后总支出和可支配余额保持不变。</Text>
        </>}
        {deleting && <Text size="sm" c="red">确定删除所选账单吗？批量删除后无法撤销。</Text>}
        <Group grow>
          <Button variant="default" disabled={busy} onClick={() => setChange(null)}>取消</Button>
          <Button loading={busy} color={deleting ? 'red' : 'ink'} onClick={() => void run(apply)}>
            {deleting ? '确认删除' : '确认修改'}
          </Button>
        </Group>
      </Stack>}
    </Modal>
  </Stack>
}
