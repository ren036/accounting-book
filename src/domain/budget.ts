import type { Transaction } from './transaction'
import { currentMonth, getMonthEndDate } from '../lib/dates'
import { roundMoney } from '../lib/money'

export type MonthlyBudget = {
  month: string
  amount: number
}

type BudgetProgress = {
  spent: number
  remaining: number
  percentage: number
}

export function summarizeBudget(transactions: Transaction[], budget: MonthlyBudget): BudgetProgress {
  const spent = summarizeDailyExpense(transactions, budget.month)

  return {
    spent,
    remaining: roundMoney(budget.amount - spent),
    percentage: budget.amount > 0 ? spent / budget.amount * 100 : 0
  }
}

export function getBudgetPace(month: string, remaining: number, today = new Date()) {
  const daysInMonth = Number(getMonthEndDate(month).slice(-2))
  const current = currentMonth(today)
  const remainingDays = month < current ? 0 : month > current ? daysInMonth : daysInMonth - today.getDate() + 1
  return {
    remainingDays,
    dailyAllowance: remainingDays ? Math.floor(Math.max(Math.round(remaining * 100), 0) / remainingDays) / 100 : null,
    period: month < current ? 'past' as const : month > current ? 'future' as const : 'current' as const,
  }
}

function summarizeDailyExpense(transactions: Transaction[], prefix: string): number {
  return roundMoney(transactions.reduce((total, transaction) => {
    if (
      transaction.type !== 'expense'
      || transaction.includeInBudget === false
      || !transaction.occurredAt.startsWith(prefix)
    ) return total

    return total + transaction.amount
  }, 0))
}
