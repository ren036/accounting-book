import { dayTypeOf, getMonthEndDate, shiftMonth } from '../lib/dates'
import { fromCents, toCents } from '../lib/money'
import { buildMonthCalendar } from './calendar'
import { groupTransactionsByDay, summarizeCategoriesByPrefix, summarizeMonth, summarizeYear, summarizeYearMonths } from './summary'
import { isDailyExpense, type Transaction, type TransactionScope } from './transaction'
import { monthSearchFilters, yearSearchFilters } from './transactionSearch'

type Range = { startDate: string; endDate: string }

function rangeFor(period: string, today: string): Range {
  const range = period.length === 4 ? yearSearchFilters(period) : monthSearchFilters(period)
  return { ...range, endDate: range.endDate < today ? range.endDate : today }
}

function inRange(rows: Transaction[], range: Range) {
  return rows.filter(row => {
    const date = row.occurredAt.slice(0, 10)
    return date >= range.startDate && date <= range.endDate
  })
}

// Completed periods use their own last day. A period in progress uses the same
// day number on each side, including February in a leap year.
export function comparisonRanges(period: string, previous: string, today: string) {
  const current = rangeFor(period, today)
  // The first supported year has no valid preceding year.
  if (previous < '0001') return { current, base: { startDate: '', endDate: '' } }
  const base = rangeFor(previous, today)
  if (today.startsWith(period)) {
    const baseMonth = previous.length === 4 ? previous + today.slice(4, 7) : previous
    const last = getMonthEndDate(baseMonth).slice(-2)
    const day = today.slice(-2) < last ? today.slice(-2) : last
    current.endDate = today.slice(0, 8) + day
    base.endDate = baseMonth + '-' + day
  }
  return { current, base }
}

export function difference(value: number, base: number) {
  const amount = toCents(value) - toCents(base)
  return { amount: fromCents(amount), percent: base > 0 ? amount / toCents(base) * 100 : null }
}

function byMonth(rows: Transaction[]) {
  const buckets = new Map<string, Transaction[]>()
  for (const row of rows) {
    const key = row.occurredAt.slice(0, 7)
    const values = buckets.get(key)
    if (values) values.push(row)
    else buckets.set(key, [row])
  }
  return buckets
}

function compareMonth(buckets: Map<string, Transaction[]>, month: string, previous: string, today: string, scope: TransactionScope) {
  const ranges = comparisonRanges(month, previous, today)
  const current = inRange(buckets.get(month) ?? [], ranges.current)
  const base = inRange(buckets.get(previous) ?? [], ranges.base)
  const expense = summarizeMonth(current, month, scope).expense
  const prior = summarizeMonth(base, previous, scope).expense
  return { ranges, current, base, expense, prior, change: current.length && base.length ? difference(expense, prior) : null }
}

function categoryChanges(comparison: ReturnType<typeof compareMonth>, scope: TransactionScope) {
  if (!comparison.change) return []
  const amounts = (rows: Transaction[]) => new Map(summarizeCategoriesByPrefix(rows, '', 'expense', scope)
    .map(item => [item.category, item.amount]))
  const current = amounts(comparison.current)
  const base = amounts(comparison.base)
  return [...new Set([...current.keys(), ...base.keys()])].map(category => {
    const value = current.get(category) ?? 0
    const prior = base.get(category) ?? 0
    return { category, value, prior, change: difference(value, prior) }
  }).filter(item => item.change.amount !== 0)
    .sort((a, b) => Math.abs(b.change.amount) - Math.abs(a.change.amount)).slice(0, 3)
}

function dailyAverages(expenses: Transaction[], range: Range, hasRecords: boolean) {
  const counts = { weekday: 0, weekend: 0 }
  const cents = { weekday: 0, weekend: 0 }
  const prefix = range.startDate.slice(0, 8)
  for (let day = 1; day <= Number(range.endDate.slice(-2)); day++) {
    counts[dayTypeOf(prefix + String(day).padStart(2, '0'))]++
  }
  for (const row of expenses) cents[dayTypeOf(row.occurredAt)] += toCents(row.amount)
  return (['weekday', 'weekend'] as const).map(dayType => ({
    dayType, days: counts[dayType],
    average: counts[dayType] && hasRecords ? fromCents(Math.round(cents[dayType] / counts[dayType])) : null,
  }))
}

export function monthlyInsights(transactions: Transaction[], month: string, today: string, scope: TransactionScope) {
  const buckets = byMonth(transactions)
  const range = rangeFor(month, today)
  const rows = inRange(buckets.get(month) ?? [], range)
  const expenses = rows.filter(row => row.type === 'expense' && (scope === 'all' || isDailyExpense(row)))
  const previous = compareMonth(buckets, month, shiftMonth(month, -1), today, scope)
  const lastYear = compareMonth(buckets, month, shiftMonth(month, -12), today, scope)
  const trend = Array.from({ length: 12 }, (_, i) => shiftMonth(month, i - 11))
    .filter(key => key >= '0001-01').map(key => {
      const dates = rangeFor(key, today)
      const records = inRange(buckets.get(key) ?? [], dates)
      return { month: key, range: dates, expense: records.length ? summarizeMonth(records, key, scope).expense : null }
    })
  return {
    range, previous, lastYear, trend,
    summary: summarizeMonth(rows, month, scope),
    changes: categoryChanges(previous, scope),
    zeroDays: buildMonthCalendar(month, today, groupTransactionsByDay(rows), transactions).zeroDays,
    averages: dailyAverages(expenses, range, rows.length > 0),
    top: expenses.sort((a, b) => b.amount - a.amount || b.occurredAt.localeCompare(a.occurredAt)).slice(0, 10),
  }
}

export function yearOverview(rows: Transaction[], year: string, today: string, scope: TransactionScope, includeFuture = false) {
  const range = includeFuture ? yearSearchFilters(year) : rangeFor(year, today)
  const records = inRange(rows, range)
  return {
    range, records,
    summary: summarizeYear(records, year, scope),
    months: summarizeYearMonths(records, year, today.slice(0, 7), scope),
    categories: summarizeCategoriesByPrefix(records, year, 'expense', scope),
  }
}

export function savingsRate(balance: number, income: number) {
  return income > 0 ? toCents(balance) / toCents(income) * 100 : null
}

export function annualReport(rows: Transaction[], year: string, today: string) {
  const overview = yearOverview(rows, year, today, 'all')
  const previous = String(Number(year) - 1).padStart(4, '0')
  const ranges = comparisonRanges(year, previous, today)
  const currentRows = inRange(overview.records, ranges.current)
  const priorRows = inRange(rows, ranges.base)
  const current = summarizeYear(currentRows, year)
  const prior = summarizeYear(priorRows, previous)
  const buckets = byMonth(rows)
  const months = overview.months.map(item => {
    const comparison = compareMonth(buckets, item.month, shiftMonth(item.month, -1), today, 'all')
    return { ...item, change: comparison.change, rate: savingsRate(item.actualBalance, item.income),
      comparedThrough: comparison.ranges.current.endDate }
  })
  const changes = (['income', 'totalExpense', 'actualBalance'] as const).map(metric => ({
    metric, current: current[metric], prior: priorRows.length ? prior[metric] : null,
    change: currentRows.length && priorRows.length ? difference(current[metric], prior[metric]) : null,
  }))
  return { ...overview, months, ranges, changes }
}
