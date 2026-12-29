import { describe, expect, it } from 'vitest'
import type { Transaction } from './transaction'
import { annualReport, comparisonRanges, difference, monthlyInsights, savingsRate, yearOverview } from './insights'
import { forecastBudget, summarizeBudget } from './budget'
import { defaultSearchFilters, filterSearchTransactions } from './transactionSearch'

function row(occurredAt: string, amount: number, category = '餐饮', daily = true): Transaction {
  const type = category === '工资' ? 'income' : 'expense'
  return { id: occurredAt + category, type, amount, category, note: '', occurredAt, includeInBudget: type === 'expense' && daily }
}

describe('comparable periods', () => {
  it('uses common days in a short comparison month, with full historical months and years', () => {
    expect(comparisonRanges('2024-03', '2024-02', '2024-03-31')).toEqual({
      current: { startDate: '2024-03-01', endDate: '2024-03-29' }, base: { startDate: '2024-02-01', endDate: '2024-02-29' },
    })
    expect(comparisonRanges('2024-03', '2024-02', '2024-04-01').current.endDate).toBe('2024-03-31')
    expect(comparisonRanges('2024', '2023', '2024-02-29')).toEqual({
      current: { startDate: '2024-01-01', endDate: '2024-02-28' }, base: { startDate: '2023-01-01', endDate: '2023-02-28' },
    })
    expect(comparisonRanges('2024', '2023', '2025-01-01').base.endDate).toBe('2023-12-31')
  })

  it('separates missing data from a recorded period with zero spending', () => {
    const insights = monthlyInsights([row('2025-12-03', 5, '工资'), row('2026-01-01', 0.3)], '2026-01', '2026-01-07', 'daily')
    expect(insights.previous.change).toEqual({ amount: 0.3, percent: null })
    expect(insights.lastYear.change).toBeNull()
    expect(difference(0.3, 0.1)).toEqual({ amount: 0.2, percent: 200 })
    expect(insights.trend).toHaveLength(12)
    expect(insights.trend[0]).toMatchObject({ month: '2025-02', expense: null })
    expect(insights.trend[10].expense).toBe(0)
  })
})

describe('monthly insights', () => {
  const rows = [
    row('2025-03-01', 21), row('2025-03-31', 1000), row('2026-02-03', 120, '购物'),
    row('2026-02-10', 10), row('2026-03-01', 15), row('2026-03-02', 90, '旅行', false),
    row('2026-03-07 23:59:59', 20, '交通'), row('2026-03-10', 100, '工资'), row('2026-03-16', 500, '住房'),
  ]
  it('uses aligned cutoffs, ranks category rises and drops and respects scope', () => {
    const daily = monthlyInsights(rows, '2026-03', '2026-03-10', 'daily')
    expect(daily.summary.expense).toBe(35)
    expect(daily.previous.change?.amount).toBe(-95)
    expect(daily.lastYear.change?.amount).toBe(14)
    expect(daily.changes.map(item => [item.category, item.change.amount])).toEqual([['购物', -120], ['交通', 20], ['餐饮', 5]])
    expect(daily.top[0].category).toBe('交通')
    expect(daily.zeroDays).toBe(7)
    const all = monthlyInsights(rows, '2026-03', '2026-03-10', 'all')
    expect(all.top[0].category).toBe('旅行')
    expect(all.trend.at(-1)?.expense).toBe(125)
    expect(all.zeroDays).toBe(7)
  })

  it('includes zero days in weekday/weekend denominators and uses the same filters when opening details', () => {
    const all = monthlyInsights(rows, '2026-03', '2026-03-10', 'all')
    expect(all.averages).toEqual([{ dayType: 'weekday', days: 7, average: 12.86 }, { dayType: 'weekend', days: 3, average: 11.67 }])
    const weekend = filterSearchTransactions(rows, '', { ...defaultSearchFilters, ...all.range, dayType: 'weekend', type: 'expense' })
    expect(weekend.map(item => item.amount)).toEqual([15, 20])
    expect(monthlyInsights(rows, '2026-03', '2026-03-01', 'all').averages[0].average).toBeNull()
  })

  it('keeps exact totals separate from comparable days and selects ten largest entries', () => {
    const entries = Array.from({ length: 12 }, (_, i) => row('2026-03-' + String(20 + i), i + 1))
    const report = monthlyInsights([...entries, row('2026-02-01', 1)], '2026-03', '2026-03-31', 'daily')
    expect(report.summary.expense).toBe(78)
    expect(report.previous.expense).toBe(45)
    expect(report.top.map(item => item.amount)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3])
  })

  it('only forecasts after day six using elapsed calendar days and rounds once', () => {
    const bills = [row('2024-02-01', 10.01), row('2024-02-06', 200, '旅行', false), row('2024-02-09', 99)]
    expect(forecastBudget(bills, '2024-02-06', 100)).toBeNull()
    expect(forecastBudget(bills.slice(1), '2024-02-07', 100)).toBeNull()
    expect(forecastBudget(bills, '2024-02-07')).toEqual({ elapsed: 7, projected: 41.47, remaining: null })
    expect(forecastBudget(bills, '2024-02-07', 40)?.remaining).toBe(-1.47)
  })
})

describe('annual reports', () => {
  it('uses all expenses for savings, previous December for January, and matching year-to-date dates', () => {
    const rows = [row('2025-01-01', 100), row('2025-01-20', 200), row('2025-12-10', 50), row('2025-12-12', 110),
      row('2026-01-01', 5000, '工资'), row('2026-01-02', 2000), row('2026-01-07', 500, '旅行', false), row('2026-01-11', 150)]
    const report = annualReport(rows, '2026', '2026-01-10')
    expect(report.months).toHaveLength(1)
    expect(report.months[0]).toMatchObject({ actualBalance: 2500, change: { amount: 2450 }, rate: 50 })
    expect(report.changes[1].change?.amount).toBe(2400)
    expect(report.summary).toEqual(yearOverview(rows, '2026', '2026-01-10', 'all').summary)
    expect(summarizeBudget(report.records, { month: '2026-01', amount: 4000 }).spent).toBe(2000)
    expect(savingsRate(-100, 0)).toBeNull()
    expect(savingsRate(-100, 200)).toBe(-50)
  })
})
