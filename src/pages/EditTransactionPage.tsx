import { TransactionEditorPage } from './TransactionEditorPage'
import type { EditableTransactionFields, Transaction } from '../domain/transaction'
import { updateTransaction } from '../domain/transaction'
import { saveTransaction } from '../lib/db'
import { transactionSaved } from '../ui/feedback'
import { useAppData } from '../context/AppDataContext'

type EditTransactionPageProps = {
  transaction: Transaction
  viewportHeight: number
  onCancel: () => void
  onSaved: () => void
}

export function EditTransactionPage({ transaction, viewportHeight, onCancel, onSaved }: EditTransactionPageProps) {
  const { mutateLedger } = useAppData()
  async function handleSubmit(fields: EditableTransactionFields) {
    await mutateLedger(() => saveTransaction(updateTransaction(transaction, fields)), () => transactionSaved('修改成功'))
    onSaved()
  }

  return (
    <TransactionEditorPage
      title="编辑账单"
      formId="edit-transaction-form"
      viewportHeight={viewportHeight}
      initialTransaction={transaction}
      onCancel={onCancel}
      onSubmit={handleSubmit}
    />
  )
}
