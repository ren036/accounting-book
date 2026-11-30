import { ExpenseCategoryChart, MonthlyTrendChart } from '../components/StatisticsCharts'
import { getAvailableStatYears, summarizeCategoriesByPrefix, summarizeYear, summarizeYearMonths } from '../domain/summary'
import { filterTransactionsByScope, filterTransactionsByYear, type Transaction, type TransactionScope } from '../domain/transaction'
import { currentMonth } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { Box, Button, Group, Paper, SegmentedControl, Select, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { Search } from 'lucide-react'
import { SummaryMetric, balanceColor } from '../ui/display'
import { PageLayout } from '../ui/layout'

type StatsPageProps = {
  transactions: Transaction[]
  year: string
  expenseScope: TransactionScope
  onYearChange: (value: string) => void
  onExpenseScopeChange: (value: TransactionScope) => void
  onOpenMonth: (month: string) => void
  onOpenSearch: (category?: string) => void
}

export function StatsPage({ transactions, year, expenseScope, onYearChange, onExpenseScopeChange, onOpenMonth, onOpenSearch }: StatsPageProps) {
  const month = currentMonth()
  const availableYears = getAvailableStatYears(transactions, month)
  const yearTransactions = filterTransactionsByYear(transactions, year)
  const scopedTransactions = filterTransactionsByScope(yearTransactions, expenseScope)
  const summary = summarizeYear(scopedTransactions, year)
  const expenseCategories = summarizeCategoriesByPrefix(scopedTransactions, year, 'expense')
  const months = summarizeYearMonths(yearTransactions, year, month, expenseScope)
  const daily = expenseScope === 'daily'
  const expenseLabel = daily ? '日常消费' : '支出'
  const balanceLabel = daily ? '日常结余' : '结余'

  return (
    <PageLayout header={<>
        <Group justify="space-between" gap="md" wrap="nowrap">
          <Title order={2} size="h4">统计分析</Title>
          <Group gap="xs" wrap="nowrap">
            <Button variant="subtle" color="gray" size="compact-sm" leftSection={<Search size={16} aria-hidden />} onClick={() => onOpenSearch()}>搜索本年</Button>
            <Select
              w={110}
              aria-label="统计年份"
              value={year}
              data={availableYears.map((item) => ({ value: item, label: `${item}年` }))}
              onChange={(value) => value && onYearChange(value)}
            />
          </Group>
        </Group>

        <SegmentedControl
          fullWidth
          aria-label="支出范围"
          data={[{ label: '全部支出', value: 'all' }, { label: '日常消费', value: 'daily' }]}
          value={expenseScope}
          onChange={(value) => onExpenseScopeChange(value as TransactionScope)}
        />

        <Paper p="sm">
          <SimpleGrid cols={3}>
            <SummaryMetric label="总收入" value={formatMoney(summary.income)} color="teal.7" />
            <SummaryMetric label={daily ? expenseLabel : '总支出'} value={formatMoney(summary.expense)} />
            <SummaryMetric label={balanceLabel} value={`${summary.balance >= 0 ? '+' : ''}${formatMoney(summary.balance)}`} color={balanceColor(summary.balance)} />
          </SimpleGrid>
        </Paper>

      </>}>
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
          <MonthlyTrendChart months={months} expenseLabel={expenseLabel} />
          <ExpenseCategoryChart categories={expenseCategories} daily={daily} onOpenCategory={onOpenSearch} />
        </SimpleGrid>

        <Group mt="xs" justify="space-between" align="flex-end">
          <Box><Text size="xs" fw={600} c="dimmed">账目明细</Text><Title order={2} size="h4">月度明细</Title></Box>
          <Text size="xs" c="dimmed">{months.length} 个月</Text>
        </Group>
        <Stack gap="xs">
          {months.map((month) => (
            <Paper component="button" w="100%" p="md" radius="lg" ta="left" c="inherit" key={month.month} type="button" onClick={() => onOpenMonth(month.month)}>
              <SimpleGrid cols={4} spacing="xs" style={{ alignItems: 'center' }}>
                <Text fw={700}>{month.label}</Text>
                <SummaryMetric label="收入" value={formatMoney(month.income)} color="teal.7" compact />
                <SummaryMetric label={expenseLabel} value={formatMoney(month.expense)} compact />
                <SummaryMetric label={balanceLabel} value={formatMoney(month.balance)} color={balanceColor(month.balance)} compact />
              </SimpleGrid>
            </Paper>
          ))}
        </Stack>
    </PageLayout>
  )
}
