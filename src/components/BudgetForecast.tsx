import { useMemo } from 'react'
import { Stack, Text } from '@mantine/core'
import { forecastBudget } from '../domain/budget'
import type { Transaction } from '../domain/transaction'
import { formatMoney } from '../lib/money'

export function BudgetForecast({ transactions, today, budget }: {
  transactions: Transaction[]
  today: string
  budget?: number
}) {
  const prediction = useMemo(() => forecastBudget(transactions, today, budget), [transactions, today, budget])
  if (!prediction) return <Text size="xs" c="dimmed">
    {Number(today.slice(-2)) < 7 ? '从本月 7 日起，根据日常消费预测月底支出。' : '本月暂无日常消费，暂不预测。'}
  </Text>
  const { projected, remaining, elapsed } = prediction
  return <Stack gap={3} className="budget-forecast">
    <Text size="sm" fw={650}>预计月底日常消费 {formatMoney(projected)}</Text>
    {remaining !== null && <Text size="sm" c={remaining < 0 ? 'var(--clay)' : 'var(--income)'}>
      预计预算{remaining < 0 ? '超出' : '剩余'} {formatMoney(Math.abs(remaining))}
    </Text>}
    <Text size="xs" c="dimmed">按本月前 {elapsed} 天的日均消费推算，包含今天。</Text>
  </Stack>
}
