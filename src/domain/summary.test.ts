import { describe, expect, it } from 'vitest'
import { getAvailableStatYears, summarizeYearMonths } from './summary'
import type { Transaction } from './transaction'

const expense: Transaction = { id: 'a', type: 'expense', amount: 25, category: '餐饮', note: '', occurredAt: '2026-12-19', includeInBudget: false }

describe('statistical periods', () => {
  it('includes recorded later months even when viewing daily consumption before those dates', () => {
    const months = summarizeYearMonths([expense], '2026', '2026-11', 'daily')
    expect(months[0]).toMatchObject({ month: '2026-12', expense: 0, actualBalance: -25 })
    expect(months.at(-1)?.month).toBe('2026-01')
  })

  it('exposes years with imported bills and omits empty future months after the latest bill', () => {
    const transactions = [{ ...expense, occurredAt: '2028-02-01' }]
    expect(getAvailableStatYears(transactions, '2026-11')).toEqual(['2028', '2026'])
    expect(summarizeYearMonths(transactions, '2028', '2026-11').map(({ month }) => month)).toEqual(['2028-02', '2028-01'])
  })
})
