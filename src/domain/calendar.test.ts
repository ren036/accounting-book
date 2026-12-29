import { describe, expect, it } from 'vitest'
import { buildMonthCalendar } from './calendar'
import { groupMonthTransactionsByDay } from './summary'
import type { Transaction } from './transaction'

function row(date: string, type: Transaction['type'] = 'expense', amount = 0.1): Transaction {
  return { id: date, occurredAt: date, type, amount, category: '其他', note: '', includeInBudget: false }
}
function calendar(rows: Transaction[], today = '2024-03-01') {
  return buildMonthCalendar('2024-02', today, groupMonthTransactionsByDay(rows, '2024-02'), rows)
}

describe('spending calendar', () => {
  it('places leap day correctly, totals both directions by cents and includes non-daily expenses', () => {
    const result = calendar([row('2024-02-01'), row('2024-02-29 09:00:00'), row('2024-02-29 10:00:00', 'expense', 0.2), row('2024-02-29', 'income', 8)])
    expect(result.offset).toBe(4)
    expect(result.days).toHaveLength(29)
    expect(result.days[28]).toMatchObject({ date: '2024-02-29', group: { incomeCents: 800, expenseCents: 30 } })
    expect(result.peak).toBe(30)
    expect(result.zeroDays).toBe(27)
  })

  it('counts only the recorded span, including income-only days, excluding future days and blank ledgers', () => {
    expect(calendar([]).zeroDays).toBeNull()
    expect(calendar([row('2024-01-31')]).zeroDays).toBeNull()
    expect(calendar([row('2024-02-15'), row('2024-02-18', 'income'), row('2024-02-28')], '2024-02-20').zeroDays).toBe(3)
    expect(calendar([row('2024-01-01'), row('2024-03-01')]).zeroDays).toBe(29)
  })
})
