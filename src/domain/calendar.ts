import { getMonthEndDate } from '../lib/dates'
import type { DailyTransactionGroup } from './summary'
import type { Transaction } from './transaction'

export function buildMonthCalendar(month: string, today: string, groups: DailyTransactionGroup[], transactions: Transaction[]) {
  const byDate = new Map(groups.map(group => [group.date, group]))
  let first = ''
  let last = ''
  let peak = 0
  for (const { occurredAt } of transactions) {
    const date = occurredAt.slice(0, 10)
    if (date > today) continue
    if (!first || date < first) first = date
    if (date > last) last = date
  }
  let coveredDays = 0
  let zeroDays = 0
  const count = Number(getMonthEndDate(month).slice(-2))
  const days = Array.from({ length: count }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`
    const group = byDate.get(date)
    const expense = group?.expenseCents ?? 0
    peak = Math.max(peak, expense)
    if (date >= first && date <= last) {
      coveredDays++
      if (!expense) zeroDays++
    }
    return { date, group }
  })
  // Use UTC for the weekday of a date-only string in every time zone.
  const offset = new Date(month + '-01').getUTCDay()
  return { days, offset, peak, zeroDays: coveredDays ? zeroDays : null }
}
