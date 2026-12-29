import { useAppData } from '../context/AppDataContext'
import { deleteTransaction } from '../lib/db'
import { formatMoney } from '../lib/money'
import { confirmAction, showUndo } from '../ui/feedback'

export function useDeleteTransaction() {
  const { mutateLedger } = useAppData()
  return async (id: string) => {
    if (!await confirmAction({ message: '确定删除这笔账单吗？', confirmLabel: '删除', destructive: true })) return false
    await mutateLedger(async () => {
      const { row, undo, expiresAt } = await deleteTransaction(id)
      showUndo(`已删除 · ${row.category} ¥${formatMoney(row.amount)}`, expiresAt, () => mutateLedger(undo))
    })
    return true
  }
}
