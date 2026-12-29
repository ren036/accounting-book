import { useMemo, useState } from 'react'
import { ActionIcon, Alert, Box, Button, Drawer, Group, NativeSelect, Paper, SegmentedControl, SimpleGrid, Stack, Text, TextInput } from '@mantine/core'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { BatchTransactionGroups } from '../components/BatchTransactionGroups'
import { useCategories } from '../context/CategoryContext'
import { groupTransactionsByDay } from '../domain/summary'
import type { Transaction } from '../domain/transaction'
import { countSearchFilters, defaultSearchFilters, filterSearchTransactions, summarizeSearchResults, validateSearchFilters, monthSearchFilters, yearSearchFilters, type TransactionSearchFilters } from '../domain/transactionSearch'
import { currentMonth, currentYear, shiftMonth } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { balanceColor, EmptyState, SummaryMetric } from '../ui/display'
import { PageHeading, PageLayout } from '../ui/layout'

type TransactionSearchPageProps = {
  transactions: Transaction[]
  query: string
  filters: TransactionSearchFilters
  scrollId?: string
  onQueryChange: (value: string) => void
  onFiltersChange: (value: TransactionSearchFilters) => void
  onOpen: (id: string) => void
  onBack: () => void
}

const transactionTypes = [{ label: '全部收支', value: 'all' }, { label: '支出', value: 'expense' }, { label: '收入', value: 'income' }]

export function TransactionSearchPage({ transactions, query, filters, scrollId, onQueryChange, onFiltersChange, onOpen, onBack }: TransactionSearchPageProps) {
  const [filterOpen, setFilterOpen] = useState(false)
  const [draft, setDraft] = useState(filters)
  const draftError = validateSearchFilters(draft)
  const month = currentMonth()
  const shortcuts = [
    { label: '全部', dates: { startDate: '', endDate: '' } },
    { label: '本月', dates: monthSearchFilters(month) },
    { label: '上月', dates: monthSearchFilters(shiftMonth(month, -1)) },
    { label: '今年', dates: yearSearchFilters(currentYear()) },
  ]
  const appliedCategory = draft.type === filters.type ? filters.category : ''
  const { expense: expenseCategories, income: incomeCategories } = useCategories()
  const categories = useMemo(() => {
    const defaults = draft.type === 'income' ? incomeCategories : draft.type === 'expense' ? expenseCategories : [...expenseCategories, ...incomeCategories]
    const recorded = transactions.filter((item) => draft.type === 'all' || item.type === draft.type).map((item) => item.category)
    return [...new Set([...defaults, ...recorded, appliedCategory].filter(Boolean))]
  }, [transactions, draft.type, appliedCategory, expenseCategories, incomeCategories])
  const results = useMemo(() => filterSearchTransactions(transactions, query, filters), [transactions, query, filters])
  const groups = useMemo(() => groupTransactionsByDay(results).map((group) => ({
    ...group, label: `${group.date.slice(0, 4)}年${group.label}`,
  })), [results])
  const { startDate, endDate } = filters
  const fullYear = startDate.endsWith('-01-01') && endDate === `${startDate.slice(0, 4)}-12-31`
  const dateLabel = fullYear ? `${startDate.slice(0, 4)}年`
    : startDate || endDate ? `${startDate || '不限开始'} 至 ${endDate || '不限结束'}` : '全部日期'
  const summary = useMemo(() => summarizeSearchResults(results), [results])
  const filterCount = countSearchFilters(filters)
  const conditionText = [
    dateLabel,
    filters.dayType === 'weekday' ? '周一至周五' : filters.dayType === 'weekend' ? '周末' : '',
    transactionTypes.find(({ value }) => value === filters.type)?.label,
    filters.expenseScope === 'daily' ? '支出仅含日常消费' : '', filters.category,
    filters.minAmount || filters.maxAmount ? `金额 ${filters.minAmount || '0'} 至 ${filters.maxAmount || '不限'}` : '',
  ].filter(Boolean).join(' · ')

  function changeType(type: TransactionSearchFilters['type'], current: TransactionSearchFilters): TransactionSearchFilters {
    return { ...current, type, category: '', expenseScope: type === 'income' ? 'all' : current.expenseScope }
  }

  const heading = <>
    <Text size="sm" fw={700} mr="auto">找到 {results.length} 笔</Text>
    {filterCount > 0 && <Button variant="subtle" color="gray" size="compact-xs" onClick={() => onFiltersChange({ ...defaultSearchFilters })}>清除筛选</Button>}
  </>

  return (
    <>
      <PageLayout gap="sm" headerGap="sm" contentGap="sm" paddingTop="xs" scrollId={scrollId} header={<>
        <PageHeading title="搜索账单" onBack={onBack} />
        <TextInput
          aria-label="搜索账单"
          leftSection={<Search aria-hidden="true" size={19} strokeWidth={2.2} />}
          rightSection={query ? <ActionIcon color="ink" variant="light" size="sm" aria-label="清空搜索" onClick={() => onQueryChange('')}><X aria-hidden="true" size={15} /></ActionIcon> : undefined}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="搜索分类、备注、金额或收支类型"
          type="search" value={query} size="md"
        />
        <Group gap="xs" wrap="nowrap">
          <SegmentedControl flex={1} fullWidth aria-label="收支类型" data={transactionTypes} value={filters.type} onChange={(value) => onFiltersChange(changeType(value as TransactionSearchFilters['type'], filters))} />
          <Button variant="light" px="sm" leftSection={<SlidersHorizontal size={16} />} onClick={() => { setDraft({ ...filters }); setFilterOpen(true) }}>筛选{filterCount ? ` (${filterCount})` : ''}</Button>
        </Group>
        <Text size="xs" c="dimmed" lineClamp={2}>{conditionText}</Text>
        <Paper className="journal-summary" p="sm" aria-label="筛选结果合计">
          <SimpleGrid cols={3} spacing="xs">
            <SummaryMetric label="收入合计" value={formatMoney(summary.income)} color="teal.7" />
            <SummaryMetric label="支出合计" value={formatMoney(summary.expense)} />
            <SummaryMetric label="收支结余" value={formatMoney(summary.balance)} color={balanceColor(summary.balance)} />
          </SimpleGrid>
        </Paper>
      </>}>
        {groups.length === 0 ? <>
          <Group>{heading}</Group>
          <EmptyState>{query.trim() || filterCount ? '没有找到符合条件的账单' : '还没有账单'}</EmptyState>
        </> : <BatchTransactionGroups key={JSON.stringify([query, filters])} groups={groups} heading={heading} onOpen={onOpen} />}
      </PageLayout>

      <Drawer opened={filterOpen} onClose={() => setFilterOpen(false)} title="筛选账单">
        <Stack component="form" gap="md" pb="env(safe-area-inset-bottom)" onSubmit={(event) => {
          event.preventDefault()
          if (draftError) return
          onFiltersChange({ ...draft, minAmount: draft.minAmount.trim(), maxAmount: draft.maxAmount.trim() }); setFilterOpen(false)
        }}>
          <NativeSelect label="收支类型" value={draft.type} onChange={(event) => setDraft(changeType(event.target.value as TransactionSearchFilters['type'], draft))} data={transactionTypes} />
          <NativeSelect label="分类" value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} data={[{ value: '', label: '全部分类' }, ...categories.map((category) => ({ value: category, label: category }))]} />
          {draft.type !== 'income' && <Box><Text size="sm" fw={500} mb={4}>支出范围</Text><SegmentedControl fullWidth aria-label="支出范围" value={draft.expenseScope} onChange={(value) => setDraft({ ...draft, expenseScope: value as TransactionSearchFilters['expenseScope'] })} data={[{ value: 'all', label: '全部支出' }, { value: 'daily', label: '仅日常消费' }]} /></Box>}
          <Box>
            <Text size="sm" fw={500} mb={4}>日期范围</Text>
            <Group grow gap={6} wrap="nowrap">
              {shortcuts.map(({ label, dates }) => {
                const active = dates.startDate === draft.startDate && dates.endDate === draft.endDate
                return <Button key={label} type="button" size="xs" px={2} aria-pressed={active}
                  variant={active ? 'filled' : 'light'} onClick={() => setDraft({ ...draft, ...dates })}>{label}</Button>
              })}
            </Group>
          </Box>
          <SimpleGrid cols={2} spacing="xs">
            <TextInput label="开始日期" type="date" value={draft.startDate} onChange={(event) => setDraft({ ...draft, startDate: event.target.value })} />
            <TextInput label="结束日期" type="date" value={draft.endDate} onChange={(event) => setDraft({ ...draft, endDate: event.target.value })} />
          </SimpleGrid>
          <Text size="xs" c="dimmed" mt={-8}>可自定义起止日期，包含首尾两天。</Text>
          <SegmentedControl aria-label="星期范围" fullWidth value={draft.dayType ?? 'all'}
            data={[{ label: '不限星期', value: 'all' }, { label: '周一至周五', value: 'weekday' }, { label: '周末', value: 'weekend' }]}
            onChange={value => setDraft({ ...draft, dayType: value === 'weekday' || value === 'weekend' ? value : undefined })} />
          <SimpleGrid cols={2} spacing="xs">
            <TextInput label="最低金额" inputMode="decimal" placeholder="不限" value={draft.minAmount} onChange={(event) => setDraft({ ...draft, minAmount: event.target.value })} />
            <TextInput label="最高金额" inputMode="decimal" placeholder="不限" value={draft.maxAmount} onChange={(event) => setDraft({ ...draft, maxAmount: event.target.value })} />
          </SimpleGrid>
          {draftError && <Alert color="red" role="alert">{draftError}</Alert>}
          <Group grow><Button type="button" variant="light" color="gray" onClick={() => setDraft({ ...defaultSearchFilters })}>重置筛选</Button><Button type="submit" disabled={Boolean(draftError)}>应用筛选</Button></Group>
        </Stack>
      </Drawer>
    </>
  )
}
