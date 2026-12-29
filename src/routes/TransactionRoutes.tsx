import { lazy } from 'react'
import { Button, Center, Flex, Text } from '@mantine/core'
import { useOutlet, useParams, useSearchParams } from 'react-router-dom'
import { useAppData } from '../context/AppDataContext'
import { dueReminderDate } from '../domain/templates'
import { useLedgerNavigation } from '../hooks/useLedgerNavigation'
import { isSupportedOccurredAt, todayInputValue } from '../lib/dates'
import { useDeleteTransaction } from '../hooks/useDeleteTransaction'
import { transactionPath } from './ledgerPaths'

const EditTransactionPage = lazy(async () => ({ default: (await import('../pages/EditTransactionPage')).EditTransactionPage }))
const EntryPage = lazy(async () => ({ default: (await import('../pages/EntryPage')).EntryPage }))
const TransactionDetailPage = lazy(async () => ({ default: (await import('../pages/TransactionDetailPage')).TransactionDetailPage }))

export function EntryRoute({ viewportHeight }: { viewportHeight: number }) {
  const { back, open } = useLedgerNavigation()
  const templates = useOutlet()
  const [params] = useSearchParams()
  const { billTemplates, transactions } = useAppData()
  const templateId = params.get('template')
  const copyId = templateId ? null : params.get('copy')
  const copy = copyId ? transactions.find(row => row.id === copyId) : undefined
  if (copyId && !copy) return <NotFoundPage onBack={() => back('/')} />
  const template = templateId ? billTemplates.find(({ id }) => id === templateId) : undefined
  const due = params.get('due')
  const today = todayInputValue()
  if ((templateId && !template) || (due !== null && (!template || dueReminderDate(template, today) !== due))) {
    return <Center h="100%"><Flex direction="column" align="center" gap="sm">
      <Text c="dimmed">{due !== null ? '这期提醒已处理、暂停或变更' : '找不到这个账单模板'}</Text>
      <Button variant="subtle" onClick={() => back('/templates')}>返回</Button>
    </Flex></Center>
  }
  const type = params.get('type') === 'income' ? 'income' : 'expense'
  const date = params.get('date') ?? ''
  const initialDate = due ?? (date.length === 10 && isSupportedOccurredAt(date) && date <= today ? date : undefined)
  const reminder = due && template ? { templateId: template.id, date: due, name: template.name } : undefined
  const exit = () => back(templateId ? '/templates' : '/')
  // Keep the draft mounted while managing templates, including on browser back.
  return <>
    <div hidden={Boolean(templates)} style={{ height: '100%' }}>
      <EntryPage
        key={copyId ? `copy:${copyId}` : templateId ? `${templateId}:${due ?? ''}` : 'regular'}
        viewportHeight={viewportHeight}
        initialType={type}
        initialDate={copy ? today : initialDate}
        initialPreset={copy ?? template}
        reminder={reminder}
        onOpenTemplates={(date) => open(`/entry/templates?${new URLSearchParams({ type, date })}`)}
        onCancel={exit}
        onSaved={(continueEntry) => { if (!continueEntry) exit() }}
      />
    </div>
    {templates}
  </>
}

export function TransactionDetailRoute() {
  const id = useTransactionId()
  const remove = useDeleteTransaction()
  const data = useAppData()
  const { open, back, state } = useLedgerNavigation()
  const transaction = data.transactions.find((item) => item.id === id)
  if (!transaction) return <NotFoundPage onBack={() => back('/')} />
  return <TransactionDetailPage
    transaction={transaction}
    onBack={() => back('/')}
    onDelete={async () => { if (await remove(id)) back('/') }}
    onEdit={() => open(transactionPath(id, true), { fromDashboardList: state?.fromDashboardList })}
    onRepeat={() => open(`/entry?${new URLSearchParams({ copy: id })}`)}
  />
}

export function EditTransactionRoute({ viewportHeight }: { viewportHeight: number }) {
  const id = useTransactionId()
  const data = useAppData()
  const { back, state } = useLedgerNavigation()
  const transaction = data.transactions.find((item) => item.id === id)
  const returnToDetail = () => back(transactionPath(id))
  if (!transaction) return <NotFoundPage onBack={() => back('/')} />
  return <EditTransactionPage
    key={id}
    transaction={transaction}
    viewportHeight={viewportHeight}
    onCancel={returnToDetail}
    onSaved={state?.fromDashboardList ? () => back('/', 2) : returnToDetail}
  />
}

function useTransactionId() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  return id === 'record' ? params.get('id') ?? id : id
}

function NotFoundPage({ onBack }: { onBack: () => void }) { return <Center h="100%"><Flex direction="column" align="center" gap="sm"><Text c="dimmed">找不到这笔账单</Text><Button variant="subtle" onClick={onBack}>返回</Button></Flex></Center> }
