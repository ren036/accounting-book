import type { annualReport, difference } from '../../domain/insights'
import { formatMoney } from '../../lib/money'

export type AnnualData = ReturnType<typeof annualReport>
export const metrics = { income: '收入', totalExpense: '全部支出', actualBalance: '实际结余' }

export function changeText(change: ReturnType<typeof difference> | null) {
  if (!change) return '暂无对比'
  const { amount } = change
  return (amount > 0 ? '+' : amount < 0 ? '−' : '') + formatMoney(Math.abs(amount))
}

export function rateText(rate: number | null) {
  return rate === null ? '—' : rate.toFixed(1) + '%'
}

export function period(start: string, end: string) {
  const month = Number(start.slice(5, 7))
  return `${start.slice(0, 4)}年${month}月1日至${Number(end.slice(5, 7)) === month ? '' : Number(end.slice(5, 7)) + '月'}${Number(end.slice(-2))}日`
}
