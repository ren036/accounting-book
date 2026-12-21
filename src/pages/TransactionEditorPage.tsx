import type { EditableTransactionFields, Transaction, TransactionType } from '../domain/transaction'
import type { BillTemplate, TemplateFields } from '../domain/templates'
import { TransactionForm } from '../components/TransactionForm'
import { useState } from 'react'

type TransactionEditorPageProps = {
  title: string
  formId: string
  viewportHeight: number
  initialTransaction?: Transaction
  initialType?: TransactionType
  initialDate?: string
  initialPreset?: TemplateFields
  templates?: BillTemplate[]
  onOpenTemplates?: (date: string) => void
  reminderLabel?: string
  onCancel: () => void
  onSubmit: (fields: EditableTransactionFields, continueEntry?: boolean) => Promise<void>
}

export function TransactionEditorPage({
  title,
  formId,
  viewportHeight,
  initialTransaction,
  initialType,
  initialDate,
  initialPreset,
  templates,
  onOpenTemplates,
  reminderLabel,
  onCancel,
  onSubmit,
}: TransactionEditorPageProps) {
  const [saving, setSaving] = useState(false)
  return (
    <section className="journal journal-editor">
      <header className="entry-heading">
        <button type="button" disabled={saving} onClick={onCancel}>取消</button>
        <h1>{title}</h1>
        <button type="submit" form={formId} aria-label="保存" disabled={saving}>{saving ? '保存中' : '保存'}</button>
      </header>
      <TransactionForm
        id={formId}
        viewportHeight={viewportHeight}
        initialTransaction={initialTransaction}
        initialType={initialType}
        initialDate={initialDate}
        initialPreset={initialPreset}
        templates={templates}
        onOpenTemplates={onOpenTemplates}
        reminderLabel={reminderLabel}
        onSubmit={onSubmit}
        onSubmittingChange={setSaving}
      />
    </section>
  )
}
