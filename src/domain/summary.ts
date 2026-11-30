import { filterTransactionsByScope, type Transaction, type TransactionScope, type TransactionType } from './transaction'
import { roundMoney } from '../lib/money'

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
  actualBalance: number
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
  const currentYear = currentMonth?.slice(0, 4)
  const elapsedMonths = !currentYear || year < currentYear ? 12 : year === currentYear ? Number(currentMonth?.slice(5, 7)) : 0
  const upperBoundMonth = transactions.reduce((latest, transaction) => (
    transaction.occurredAt.startsWith(`${year}-`) ? Math.max(latest, Number(transaction.occurredAt.slice(5, 7))) : latest
  ), elapsedMonths)
  const scopedTransactions = filterTransactionsByScope(transactions, scope)
  return Array.from({ length: upperBoundMonth }, (_item, index) => upperBoundMonth - index).map((monthNumber) => {
    const month = `${year}-${String(monthNumber).padStart(2, '0')}`
    const actual = summarizeMonth(transactions, month)
    const summary = scope === 'daily' ? summarizeMonth(scopedTransactions, month) : actual
    return {
      ...summary,
      month,
      label: `${monthNumber}月`,
      actualBalance: actual.balance
    }
  })
}

export function getAvailableStatYears(transactions: Transaction[], currentMonth: string): string[] {
  const currentYear = currentMonth.slice(0, 4)
  const years = new Set([currentYear, ...transactions.map(({ occurredAt }) => occurredAt.slice(0, 4)).filter((year) => /^\d{4}$/.test(year) && year !== '0000')])
  const oldestYear = Math.min(Number(currentYear), ...Array.from(years, Number))
  for (let year = Number(currentYear); year >= oldestYear; year--) years.add(String(year).padStart(4, '0'))
  return [...years].sort().reverse()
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
    balance: roundMoney(totals.income - totals.expense)
  }
}
