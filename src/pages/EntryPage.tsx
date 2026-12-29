import { TransactionEditorPage } from './TransactionEditorPage'
import type { EditableTransactionFields, TransactionType } from '../domain/transaction'
import type { TemplateFields } from '../domain/templates'
import { confirmBillReminder, saveTransaction } from '../lib/db'
import { transactionSaved } from '../ui/feedback'
import { useRef } from 'react'
import { useAppData } from '../context/AppDataContext'

type EntryPageProps = {
  viewportHeight: number
  initialType?: TransactionType
  initialDate?: string
  initialPreset?: TemplateFields
  reminder?: { templateId: string; date: string; name: string }
  onOpenTemplates: (date: string) => void
  onCancel: () => void
  onSaved: (continueEntry?: boolean) => void
}

export function EntryPage({ viewportHeight, initialType, initialDate, initialPreset, reminder, onOpenTemplates, onCancel, onSaved }: EntryPageProps) {
  const pendingId = useRef<string | null>(null)
  const { billTemplates, mutateLedger } = useAppData()
  async function handleSubmit(fields: EditableTransactionFields, continueEntry?: boolean) {
    const id = pendingId.current ??= crypto.randomUUID()
    const transaction = { id, ...fields }
    const write = reminder
      ? () => confirmBillReminder(reminder.templateId, reminder.date, transaction)
      : () => saveTransaction(transaction)
    await mutateLedger(write, () => {
      pendingId.current = null
      transactionSaved('保存成功', 1500)
    })
    onSaved(!reminder && continueEntry)
  }

  return <TransactionEditorPage
    title={reminder ? '确认周期账单' : '记一笔'}
    formId="entry-transaction-form"
    viewportHeight={viewportHeight}
    initialType={initialType}
    initialDate={initialDate}
    initialPreset={initialPreset}
    templates={reminder ? undefined : billTemplates}
    onOpenTemplates={initialPreset ? undefined : onOpenTemplates}
    reminderLabel={reminder ? `${reminder.name} · ${reminder.date} 这期` : undefined}
    onCancel={onCancel}
    onSubmit={handleSubmit}
  />
}
