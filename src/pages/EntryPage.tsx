import { TransactionEditorPage } from './TransactionEditorPage'
import type { EditableTransactionFields } from '../domain/transaction'
import { saveTransaction } from '../lib/db'
import { showMessage } from '../ui/feedback'
import { useRef } from 'react'
import { useAppData } from '../context/AppDataContext'

type EntryPageProps = {
  viewportHeight: number
  onCancel: () => void
  onSaved: (continueEntry?: boolean) => Promise<void>
}

export function EntryPage({ viewportHeight, onCancel, onSaved }: EntryPageProps) {
  const pendingId = useRef<string | null>(null)
  const { transactions } = useAppData()
  async function handleSubmit(fields: EditableTransactionFields, continueEntry?: boolean) {
    pendingId.current ??= crypto.randomUUID()
    await saveTransaction({ id: pendingId.current, ...fields })
    await onSaved(continueEntry)
    pendingId.current = null
    showMessage('保存成功')
  }

  return <TransactionEditorPage title="记一笔" formId="entry-transaction-form" viewportHeight={viewportHeight} onCancel={onCancel} onSubmit={handleSubmit} recentTransactions={transactions} />
}
