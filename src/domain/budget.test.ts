import { describe, expect, it } from 'vitest'
import { getBudgetPace, summarizeBudget } from './budget'

describe('budget daily allowance', () => {
  it('includes today, including on the last day of the month', () => {
    expect(getBudgetPace('2026-11', 100, new Date(2026, 10, 20))).toEqual({ remainingDays: 11, dailyAllowance: 9.09, period: 'current' })
    expect(getBudgetPace('2026-11', 100, new Date(2026, 10, 30))).toEqual({ remainingDays: 1, dailyAllowance: 100, period: 'current' })
  })

  it('handles leap years and future months across a year boundary', () => {
    expect(getBudgetPace('2024-02', 29, new Date(2024, 1, 1)).remainingDays).toBe(29)
    expect(getBudgetPace('2026-02', 28, new Date(2026, 1, 1)).remainingDays).toBe(28)
    expect(getBudgetPace('2027-01', 310, new Date(2026, 11, 20))).toEqual({ remainingDays: 31, dailyAllowance: 10, period: 'future' })
  })

  it('does not suggest spending from an exceeded budget or a finished month', () => {
    expect(getBudgetPace('2026-11', -20, new Date(2026, 10, 20)).dailyAllowance).toBe(0)
    expect(getBudgetPace('2026-10', 100, new Date(2026, 10, 20))).toEqual({ remainingDays: 0, dailyAllowance: null, period: 'past' })
  })

  it('rounds the allowance down so the suggested daily spending does not exceed the remaining budget', () => {
    expect(getBudgetPace('2026-11', 10, new Date(2026, 10, 28)).dailyAllowance).toBe(3.33)
    expect(getBudgetPace('2026-11', 0.01, new Date(2026, 10, 28)).dailyAllowance).toBe(0)
  })

  it('keeps budget totals at currency precision and excludes non-daily expenses', () => {
    const base = { id: 'a', type: 'expense' as const, category: '餐饮', note: '', occurredAt: '2026-11-20', includeInBudget: true }
    const result = summarizeBudget([{ ...base, amount: 0.1 }, { ...base, id: 'b', amount: 0.2 }, { ...base, id: 'c', amount: 100, includeInBudget: false }], { month: '2026-11', amount: 1 })
    expect(result.spent).toBe(0.3)
    expect(result.remaining).toBe(0.7)
  })
})
