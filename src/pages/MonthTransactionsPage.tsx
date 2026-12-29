import { useMemo } from 'react'
import { BatchTransactionGroups } from '../components/BatchTransactionGroups'
import { CategoryChart } from '../components/StatisticsCharts'
import type { MonthlyBudget } from '../domain/budget'
import { summarizeBudgetSpending } from '../domain/budget'
import { filterMonthTransactionsByType, groupMonthTransactionsByDay, summarizeCategoriesByPrefix, summarizeMonth } from '../domain/summary'
import { filterTransactionsByScope, type Transaction, type TransactionScope, type TransactionType } from '../domain/transaction'
import { currentMonth, shiftMonth } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { ActionIcon, Button, Group, Paper, SegmentedControl, Select, SimpleGrid, Text } from '@mantine/core'
import { ArrowLeft, Plus, Search } from 'lucide-react'
import { EmptyState, SummaryMetric, balanceColor } from '../ui/display'
import { PageLayout } from '../ui/layout'

type MonthTransactionsPageProps = {
  month: string
  transactions: Transaction[]
  budget?: MonthlyBudget
  budgetMonths: string[]
  categoryBudgetCount: number
  activeType: TransactionType
  onTypeChange: (value: TransactionType) => void
  expenseScope: TransactionScope
  onExpenseScopeChange: (value: TransactionScope) => void
  onBack: () => void
  onChangeMonth: (month: string) => void
  onOpen: (id: string) => void
  onOpenBudget: () => void
  onOpenSearch: (category?: string) => void
  onCreate?: () => void
}

export function MonthTransactionsPage({ month, transactions, budget, budgetMonths, categoryBudgetCount, activeType, onTypeChange, expenseScope, onExpenseScopeChange, onBack, onChangeMonth, onOpen, onOpenBudget, onOpenSearch, onCreate }: MonthTransactionsPageProps) {
  const selectableMonths = useMemo(() => {
    const recordedMonths = transactions
      .map((transaction) => transaction.occurredAt.slice(0, 7))
      .filter((value) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value))
    const boundaries = [...recordedMonths, ...budgetMonths, currentMonth(), month].sort()
    const oldestMonth = boundaries[0]
    const newestMonth = boundaries.at(-1) ?? month
    const options: string[] = []

    for (let value = newestMonth; value >= oldestMonth; value = shiftMonth(value, -1)) {
      options.push(value)
    }
    return options
  }, [month, transactions, budgetMonths])
  const daily = expenseScope === 'daily'
  const scopedTransactions = filterTransactionsByScope(transactions, expenseScope)
  const summary = summarizeMonth(transactions, month, expenseScope)
  const budgetProgress = budget ? summarizeBudgetSpending(summary.dailyExpense, budget.amount) : null
  const filteredTransactions = filterMonthTransactionsByType(scopedTransactions, month, activeType)
  const categories = summarizeCategoriesByPrefix(filteredTransactions, month, activeType)
  const groups = groupMonthTransactionsByDay(filteredTransactions, month)
  const typeLabel = activeType === 'income' ? '收入' : daily ? '日常消费' : '支出'
  const emptyText = `这个月还没有${typeLabel}`

  return (
    <PageLayout gap="xs" headerGap="xs" contentGap="sm" paddingTop="xs" header={<>
        <Group className="month-heading" gap="xs" wrap="nowrap">
          <ActionIcon variant="subtle" size="lg" aria-label="返回" onClick={onBack}><ArrowLeft size={22} /></ActionIcon>
          <Select
            w={216} variant="unstyled"
            aria-label="选择账单月份"
            value={month}
            data={selectableMonths.map((value) => ({ value, label: `${value.replace('-', '年')}月账单` }))}
            onChange={(value) => value && onChangeMonth(value)}
            allowDeselect={false}
          />
        </Group>

        <SegmentedControl
          fullWidth
          aria-label="支出范围"
          data={[{ label: '全部支出', value: 'all' }, { label: '日常消费', value: 'daily' }]}
          value={expenseScope}
          onChange={(value) => onExpenseScopeChange(value as TransactionScope)}
        />
        <Paper className="journal-summary" p="sm"><SimpleGrid cols={3} spacing="xs">
          <SummaryMetric label="收入" value={formatMoney(summary.income)} color="teal.7" />
          <SummaryMetric label={daily ? '日常消费' : '总支出'} value={formatMoney(summary.expense)} />
          <SummaryMetric label="实际结余" value={formatMoney(summary.actualBalance)} color={balanceColor(summary.actualBalance)} />
        </SimpleGrid>
          {daily && summary.dailyExpense !== summary.totalExpense &&
            <Text mt={6} ta="center" size="xs" c="dimmed">实际结余已扣除全部支出 {formatMoney(summary.totalExpense)}</Text>}
        </Paper>
        <Group gap="xs" justify="space-between" wrap="nowrap">
          <Text size="sm" c="dimmed">
            {budgetProgress
              ? `${budgetProgress.remaining < 0 ? '预算超出' : '预算剩余'} ${formatMoney(Math.abs(budgetProgress.remaining))}`
              : categoryBudgetCount ? `分类预算 ${categoryBudgetCount} 项` : '未设置预算'}
          </Text>
          <Button size="compact-xs" variant="light" onClick={onOpenBudget}>{budget || categoryBudgetCount > 0 ? '管理预算' : '设置预算'}</Button>
        </Group>
        <SegmentedControl
          fullWidth
          data={[
            { label: '支出', value: 'expense' },
            { label: '收入', value: 'income' },
          ]}
          value={activeType}
          onChange={(value) => onTypeChange(value as TransactionType)}
        />
      </>}>
        <Group gap="xs" justify="space-between">
          <Button variant="subtle" color="gray" size="sm" leftSection={<Search size={16} aria-hidden />} onClick={() => onOpenSearch()}>搜索</Button>
          {onCreate && <Button variant="light" size="compact-sm" leftSection={<Plus size={16} />} onClick={onCreate}>记一笔</Button>}
        </Group>
        <CategoryChart
          categories={categories}
          eyebrow="月度构成"
          title={`${typeLabel}分类`}
          totalLabel={activeType === 'expense' && daily ? typeLabel : `总${typeLabel}`}
          onOpenCategory={onOpenSearch}
        />
        {groups.length === 0 ? (
          <EmptyState>{emptyText}</EmptyState>
        ) : (
          <BatchTransactionGroups key={`${month}:${activeType}:${expenseScope}`} groups={groups} onOpen={onOpen} />
        )}
    </PageLayout>
  )
}
