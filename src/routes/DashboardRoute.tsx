import { useEffect, useState } from 'react'
import { getBackupStatus } from '../lib/db'
import { usePageState } from '../context/PageStateContext'
import { useAppData } from '../context/AppDataContext'
import { getTotalSavings, summarizeDisposable } from '../domain/savings'
import { dueReminderDate } from '../domain/templates'
import { monthSearchFilters } from '../domain/transactionSearch'
import { useLedgerNavigation } from '../hooks/useLedgerNavigation'
import { useToday } from '../hooks/useToday'
import { currentMonth } from '../lib/dates'
import { DashboardPage } from '../pages/DashboardPage'
import { budgetPath, monthPath, transactionPath } from './ledgerPaths'

export function DashboardRoute() {
  const { open } = useLedgerNavigation()
  const data = useAppData()
  const today = useToday()
  const [backupDue, setBackupDue] = useState(false)
  const [dismissed, setDismissed] = usePageState('backup-dismissed', '')
  const hasData = Boolean(data.transactions.length || data.budgets.length || data.categoryBudgets.length ||
    data.billTemplates.length || data.savingsMovements.length || data.openingDisposableBalance ||
    data.savingsBuckets.some(({ kind }) => kind === 'goal'))

  useEffect(() => {
    let active = true
    if (!hasData || dismissed === today) return
    void getBackupStatus().then(({ lastJsonAt, changes }) => {
      const days = lastJsonAt ? (Date.parse(today) - Date.parse(lastJsonAt.slice(0, 10))) / 86400000 : 0
      if (active) setBackupDue(!lastJsonAt || (changes > 0 && days >= 7))
    }).catch(() => { if (active) setBackupDue(false) })
    return () => { active = false }
  }, [hasData, today, dismissed, data.transactions])

  const month = currentMonth()
  const disposableBalance = summarizeDisposable(data.transactions, data.savingsMovements, data.openingDisposableBalance).balance
  return <DashboardPage
    transactions={data.transactions}
    budgets={data.budgets}
    categoryBudgetCount={data.categoryBudgets.filter((budget) => budget.month === month).length}
    disposableBalance={disposableBalance}
    totalSavings={getTotalSavings(data.savingsMovements, data.savingsBuckets)}
    savingsAmountsHidden={data.savingsAmountsHidden}
    dueBillCount={data.billTemplates.filter((template) => dueReminderDate(template, today)).length}
    backupDue={hasData && backupDue && dismissed !== today}
    onOpenBackup={() => open('/settings')}
    onDismissBackup={() => setDismissed(today)}
    onToggleAmountsHidden={data.toggleSavingsAmountsHidden}
    onOpen={(id) => open(transactionPath(id), { fromDashboardList: true })}
    onCreate={() => open('/entry')}
    onOpenBudget={() => open(budgetPath(month))}
    onOpenSavings={() => open('/funds?tab=savings')}
    onOpenMonth={(selectedMonth, type, scope) => open(monthPath(selectedMonth, { type, scope }))}
    onOpenSearch={() => open('/stats/search', { searchFilters: monthSearchFilters(month) })}
    onOpenTemplates={() => open('/templates')}
  />
}
