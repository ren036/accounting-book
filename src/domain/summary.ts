import { filterTransactionsByScope, type Transaction, type TransactionScope, type TransactionType } from './transaction'

export type MonthSummary = {
  income: number
  expense: number
  balance: number
}

export type CategorySummary = {
  category: string
  amount: number
}

export type MonthDetailSummary = MonthSummary & {
  month: string
  label: string
}

export type DailyTransactionGroup = {
  date: string
  label: string
  transactions: Transaction[]
}

export function summarizeMonth(transactions: Transaction[], month: string): MonthSummary {
  return summarizeByDatePrefix(transactions, month)
}

export function summarizeCategoriesByPrefix(
  transactions: Transaction[],
  prefix: string,
  type: TransactionType
): CategorySummary[] {
  const totals = transactions
    .filter((transaction) => transaction.type === type && transaction.occurredAt.startsWith(prefix))
    .reduce((result, transaction) => {
      result.set(transaction.category, (result.get(transaction.category) ?? 0) + transaction.amount)
      return result
    }, new Map<string, number>())

  return Array.from(totals)
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount)
}

export function filterMonthTransactionsByType(transactions: Transaction[], month: string, type: TransactionType): Transaction[] {
  return transactions.filter((transaction) => transaction.type === type && transaction.occurredAt.startsWith(month))
}

export function summarizeYear(transactions: Transaction[], year: string): MonthSummary {
  return summarizeByDatePrefix(transactions, year)
}

export function summarizeYearMonths(transactions: Transaction[], year: string, currentMonth?: string, scope: TransactionScope = 'all'): MonthDetailSummary[] {
  const oldestMonth = transactions.reduce<string | undefined>((oldest, transaction) => {
    const month = transaction.occurredAt.slice(0, 7)
    return oldest === undefined || month < oldest ? month : oldest
  }, undefined)
  const lowerBoundMonth = oldestMonth?.startsWith(year) ? Number(oldestMonth.slice(5, 7)) : 1
  const upperBoundMonth = currentMonth?.startsWith(year) ? Number(currentMonth.slice(5, 7)) : 12

  if (upperBoundMonth < lowerBoundMonth) return []

  const scopedTransactions = filterTransactionsByScope(transactions, scope)
  return Array.from({ length: upperBoundMonth - lowerBoundMonth + 1 }, (_item, index) => upperBoundMonth - index).map((monthNumber) => {
    const month = `${year}-${String(monthNumber).padStart(2, '0')}`
    return {
      month,
      label: `${monthNumber}月`,
      ...summarizeMonth(scopedTransactions, month)
    }
  })
}

export function getAvailableStatYears(transactions: Transaction[], currentMonth: string): string[] {
  const currentYear = Number(currentMonth.slice(0, 4))
  const oldestYear = transactions.reduce((oldest, transaction) => {
    return Math.min(oldest, Number(transaction.occurredAt.slice(0, 4)))
  }, currentYear)

  return Array.from({ length: currentYear - oldestYear + 1 }, (_item, index) => String(currentYear - index))
}

export function groupMonthTransactionsByDay(transactions: Transaction[], month: string): DailyTransactionGroup[] {
  return groupTransactionsByDay(transactions.filter((transaction) => transaction.occurredAt.startsWith(month)))
}

export function groupTransactionsByDay(transactions: Transaction[]): DailyTransactionGroup[] {
  const groups = transactions
    .reduce<Record<string, Transaction[]>>((result, transaction) => {
      const date = transaction.occurredAt.slice(0, 10)
      result[date] = result[date] ?? []
      result[date].push(transaction)
      return result
    }, {})

  return Object.entries(groups)
    .sort(([dateA], [dateB]) => dateB.localeCompare(dateA))
    .map(([date, dayTransactions]) => {
      const monthNumber = Number(date.slice(5, 7))
      const dayNumber = Number(date.slice(8, 10))
      return {
        date,
        label: `${monthNumber}月${dayNumber}日`,
        transactions: [...dayTransactions].sort((a, b) => getTimePart(b.occurredAt).localeCompare(getTimePart(a.occurredAt)))
      }
    })
}

function getTimePart(occurredAt: string): string {
  return occurredAt.match(/ (\d{2}:\d{2}:\d{2})$/)?.[1] ?? ''
}

function summarizeByDatePrefix(transactions: Transaction[], prefix: string): MonthSummary {
  const totals = transactions.reduce(
    (summary, transaction) => {
      if (!transaction.occurredAt.startsWith(prefix)) return summary

      summary[transaction.type] += transaction.amount
      return summary
    },
    { income: 0, expense: 0 }
  )

  return {
    ...totals,
    balance: totals.income - totals.expense
  }
}
