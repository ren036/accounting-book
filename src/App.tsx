import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Box, Button, Center, Flex, Loader, Text } from '@mantine/core'
import { BottomNav, type PageKey } from './components/BottomNav'
import { DashboardPage } from './pages/DashboardPage'
import { EditTransactionPage } from './pages/EditTransactionPage'
import { EntryPage } from './pages/EntryPage'
import { TransactionDetailPage } from './pages/TransactionDetailPage'
import { FundsPage, type FundsTab } from './pages/FundsPage'
import { PwaUpdatePrompt } from './components/PwaUpdatePrompt'
import { currentMonth, currentYear, getMonthEndDate, isSupportedOccurredAt, todayInputValue } from './lib/dates'
import { getTotalSavings, summarizeDisposable } from './domain/savings'
import { getAvailableStatYears } from './domain/summary'
import type { TransactionScope, TransactionType } from './domain/transaction'
import { useKeyboardViewportFrame } from './hooks/useKeyboardViewportFrame'
import { AppDataProvider, useAppData } from './context/AppDataContext'
import { PageStateProvider, usePageMemory, usePageState } from './context/PageStateContext'
import { defaultSearchFilters } from './domain/transactionSearch'
import { useLedgerNavigation } from './hooks/useLedgerNavigation'

const SettingsPage = lazy(async () => ({ default: (await import('./pages/SettingsPage')).SettingsPage }))
const StatsPage = lazy(async () => ({ default: (await import('./pages/StatsPage')).StatsPage }))
const TransactionSearchPage = lazy(async () => ({ default: (await import('./pages/TransactionSearchPage')).TransactionSearchPage }))
const MonthTransactionsPage = lazy(async () => ({ default: (await import('./pages/MonthTransactionsPage')).MonthTransactionsPage }))

export function App() {
  const { isKeyboardOpen, viewportHeight, offsetTop } = useKeyboardViewportFrame()
  return <PageStateProvider><AppDataProvider><AppFrame isKeyboardOpen={isKeyboardOpen} viewportHeight={viewportHeight} offsetTop={offsetTop} /></AppDataProvider></PageStateProvider>
}

function AppFrame({ isKeyboardOpen, viewportHeight, offsetTop }: { isKeyboardOpen: boolean; viewportHeight: number; offsetTop: number }) {
  const { initialLoading, startupError, retryStartup } = useAppData()
  return <BrowserRouter><Flex component="main" direction="column" h={viewportHeight > 0 ? viewportHeight : '100dvh'} mih={0} bg="var(--book-bg)" c="var(--book-text)" style={{ position: 'fixed', top: offsetTop, right: 0, left: 0, overflow: 'hidden' }}><PwaUpdatePrompt />{initialLoading ? <OpeningPage /> : startupError ? <Center h="100%" p="lg"><Box ta="center" role="alert"><Text fw={700}>无法读取本机账本</Text><Text my="sm" size="sm" c="dimmed">{startupError}</Text><Button onClick={() => void retryStartup()}>重新读取</Button></Box></Center> : <AppContent isKeyboardOpen={isKeyboardOpen} viewportHeight={viewportHeight} />}</Flex></BrowserRouter>
}

function AppContent({ isKeyboardOpen, viewportHeight }: { isKeyboardOpen: boolean; viewportHeight: number }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { section, open } = useLedgerNavigation()
  const memory = usePageMemory()
  const [expenseScope, setExpenseScope] = usePageState<TransactionScope>('stats-scope', 'daily')
  const statsScope = { expenseScope, onExpenseScopeChange: setExpenseScope }
  const showBottomNav = !isKeyboardOpen && !location.pathname.endsWith('/edit') && location.pathname !== '/entry'

  function openSection(page: PageKey) {
    if (page === 'entry') {
      open('/entry')
      return
    }
    if (page === 'budget') {
      if (location.pathname === '/funds') return
      const tab = memory?.get('funds-tab') === 'budget' ? 'budget' : 'savings'
      const rememberedMonth = memory?.get('budget-month')
      const month = typeof rememberedMonth === 'string' ? rememberedMonth : currentMonth()
      navigate(tab === 'budget' ? `/funds?tab=budget&month=${month}` : '/funds?tab=savings')
      return
    }
    const path = page === 'dashboard' ? '/' : `/${page}`
    if (location.pathname !== path) navigate(path)
  }

  return <>
    <Box className="book-app-enter" flex={1} mih={0} style={{ overflowX: 'hidden', overflowY: 'auto' }}>
      <Suspense fallback={<LoadingPage label="正在加载..." />}>
        <Routes>
          <Route path="/" element={<DashboardRoute />} />
          <Route path="/entry" element={<EntryRoute viewportHeight={viewportHeight} />} />
          <Route path="/funds" element={<FundsRoute />} />
          <Route path="/stats" element={<StatsRoute {...statsScope} />} />
          <Route path="/stats/search" element={<TransactionSearchRoute />} />
          <Route path="/stats/month/:month" element={<MonthRoute {...statsScope} />} />
          <Route path="/transactions/:id" element={<TransactionDetailRoute />} />
          <Route path="/transactions/:id/edit" element={<EditTransactionRoute viewportHeight={viewportHeight} />} />
          <Route path="/settings" element={<SettingsRoute />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Box>
    {showBottomNav && <BottomNav currentPage={section} onChange={openSection} />}
  </>
}

function DashboardRoute() {
  const { open } = useLedgerNavigation()
  const data = useAppData()
  const month = currentMonth()
  const disposableBalance = summarizeDisposable(data.transactions, data.savingsMovements, data.openingDisposableBalance).balance
  return <DashboardPage
    transactions={data.transactions}
    budgets={data.budgets}
    balanceCardBackground={data.balanceCardBackground}
    disposableBalance={disposableBalance}
    totalSavings={getTotalSavings(data.savingsMovements, data.savingsBuckets)}
    savingsAmountsHidden={data.savingsAmountsHidden}
    onToggleAmountsHidden={data.toggleSavingsAmountsHidden}
    onOpen={(id) => open(transactionPath(id))}
    onCreate={() => open('/entry')}
    onOpenBudget={() => open(`/funds?tab=budget&month=${month}`)}
    onOpenSavings={() => open('/funds?tab=savings')}
    onOpenMonth={(selectedMonth, type, scope) => open(`/stats/month/${selectedMonth}?type=${type}&scope=${scope}`)}
    onOpenSearch={() => open('/stats/search')}
    onBalanceCardBackgroundChange={data.handleBalanceCardBackgroundChange}
  />
}

function EntryRoute({ viewportHeight }: { viewportHeight: number }) {
  const { back } = useLedgerNavigation()
  const data = useAppData()
  const [params] = useSearchParams()
  const type = params.get('type') === 'income' ? 'income' : 'expense'
  const date = params.get('date') ?? ''
  const initialDate = date.length === 10 && isSupportedOccurredAt(date) && date <= todayInputValue() ? date : undefined
  return <EntryPage
    viewportHeight={viewportHeight}
    initialType={type}
    initialDate={initialDate}
    onCancel={() => back('/')}
    onSaved={async (continueEntry) => {
      await data.reloadTransactions()
      if (!continueEntry) back('/')
    }}
  />
}

function FundsRoute() {
  const [params, setParams] = useSearchParams()
  const { open, back, canGoBack } = useLedgerNavigation()
  const location = useLocation()
  const memory = usePageMemory()
  const data = useAppData()
  const tab: FundsTab = params.get('tab') === 'budget' ? 'budget' : 'savings'
  const monthParam = params.get('month') ?? ''
  const rememberedMonth = memory?.get('budget-month')
  const budgetMonth = isSupportedOccurredAt(`${monthParam}-01`)
    ? monthParam
    : typeof rememberedMonth === 'string' ? rememberedMonth : currentMonth()
  useEffect(() => {
    memory?.set('funds-tab', tab)
    if (tab === 'budget') memory?.set('budget-month', budgetMonth)
  }, [memory, tab, budgetMonth])

  function updateParams(key: string, value: string) {
    const next = new URLSearchParams(params)
    next.set(key, value)
    setParams(next, { replace: true, state: location.state })
  }

  return <FundsPage
    tab={tab}
    budgetMonth={budgetMonth}
    transactions={data.transactions}
    budgets={data.budgets}
    savingsBuckets={data.savingsBuckets}
    savingsMovements={data.savingsMovements}
    openingDisposableBalance={data.openingDisposableBalance}
    amountsHidden={data.savingsAmountsHidden}
    onBack={canGoBack ? () => back('/') : undefined}
    onTabChange={(value) => updateParams('tab', value)}
    onBudgetMonthChange={(value) => updateParams('month', value)}
    onBudgetsChanged={data.reloadBudgets}
    onSavingsChanged={data.reloadSavings}
    onCalibrateBalance={data.calibrateBalance}
    onToggleAmountsHidden={data.toggleSavingsAmountsHidden}
    onOpenMonth={(month) => open(`/stats/month/${month}?type=expense&scope=daily`)}
  />
}

type StatsScopeProps = {
  expenseScope: TransactionScope
  onExpenseScopeChange: (value: TransactionScope) => void
}

function StatsRoute(scope: StatsScopeProps) {
  const [selectedYear, setYear] = usePageState('stats-year', currentYear())
  const data = useAppData()
  const { open } = useLedgerNavigation()
  const availableYears = getAvailableStatYears(data.transactions, currentMonth())
  const year = availableYears.includes(selectedYear) ? selectedYear : currentYear()
  return <StatsPage
    {...scope}
    transactions={data.transactions}
    year={year}
    availableYears={availableYears}
    onYearChange={setYear}
    onOpenMonth={(month) => open(`/stats/month/${month}`)}
    onOpenSearch={(category) => open('/stats/search', {
      searchFilters: { year, expenseScope: scope.expenseScope, category: category ?? '', type: category ? 'expense' : 'all' },
    })}
  />
}

function TransactionSearchRoute() {
  const { key } = useLocation()
  return <TransactionSearchRouteContent key={key} />
}

function TransactionSearchRouteContent() {
  const { key } = useLocation()
  const { open, back, state } = useLedgerNavigation()
  const memory = usePageMemory()
  const data = useAppData()
  const searchId = state?.searchFilters ? `search:${key}` : 'search'
  const sourceQuery = state?.searchQueryKey ? memory?.get(state.searchQueryKey) : undefined
  const [query, setQuery] = usePageState(`${searchId}:query`, typeof sourceQuery === 'string' ? sourceQuery : '')
  const [filters, setFilters] = usePageState(`${searchId}:filters`, { ...defaultSearchFilters, ...state?.searchFilters })
  return <TransactionSearchPage
    transactions={data.transactions}
    query={query}
    filters={filters}
    scrollId={searchId}
    onQueryChange={setQuery}
    onFiltersChange={setFilters}
    onOpen={(id) => open(transactionPath(id))}
    onBack={() => back('/stats')}
  />
}

function MonthRoute(scope: StatsScopeProps) {
  const { month = '' } = useParams()
  if (!isSupportedOccurredAt(`${month}-01`)) return <Navigate to="/stats" replace />
  return <MonthRouteContent {...scope} key={month} month={month} />
}

function MonthRouteContent({ month, expenseScope, onExpenseScopeChange }: StatsScopeProps & { month: string }) {
  const data = useAppData()
  const { open, back } = useLedgerNavigation()
  const location = useLocation()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [rememberedType, setRememberedType] = usePageState<TransactionType>(`month-type:${month}`, 'expense')
  const typeParam = params.get('type')
  const scopeParam = params.get('scope')
  const type = typeParam === 'income' || typeParam === 'expense' ? typeParam : rememberedType
  const scope = scopeParam === 'all' || scopeParam === 'daily' ? scopeParam : expenseScope
  const monthEnd = getMonthEndDate(month)
  const today = todayInputValue()

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(params)
    next.set(key, value)
    setParams(next, { replace: true, state: location.state })
  }

  return <MonthTransactionsPage
    month={month}
    transactions={data.transactions}
    budget={data.budgets.find((budget) => budget.month === month)}
    budgetMonths={data.budgets.map((budget) => budget.month)}
    activeType={type}
    onTypeChange={(value) => typeParam ? updateParam('type', value) : setRememberedType(value)}
    expenseScope={scope}
    onExpenseScopeChange={(value) => scopeParam ? updateParam('scope', value) : onExpenseScopeChange(value)}
    onBack={() => back('/stats')}
    onChangeMonth={(nextMonth) => navigate(`/stats/month/${nextMonth}${location.search}`, { replace: true, state: location.state })}
    onOpen={(id) => open(transactionPath(id))}
    onOpenBudget={() => open(`/funds?tab=budget&month=${month}`)}
    onCreate={month <= currentMonth() ? () => open(`/entry?type=${type}&date=${monthEnd < today ? monthEnd : today}`) : undefined}
    onOpenSearch={(category) => open('/stats/search', {
      searchFilters: { year: month.slice(0, 4), startDate: `${month}-01`, endDate: monthEnd, type, expenseScope: type === 'expense' ? scope : 'all', category: category ?? '' },
      searchQueryKey: `month-search:${month}`,
    })}
  />
}

function TransactionDetailRoute() {
  const id = useTransactionId()
  const data = useAppData()
  const { open, back } = useLedgerNavigation()
  const transaction = data.transactions.find((item) => item.id === id)
  if (!transaction) return <NotFoundPage onBack={() => back('/')} />
  return <TransactionDetailPage
    transaction={transaction}
    onBack={() => back('/')}
    onDeleted={async (transactionId) => {
      await data.removeTransaction(transactionId)
      back('/')
    }}
    onEdit={() => open(transactionPath(id, true))}
  />
}

function EditTransactionRoute({ viewportHeight }: { viewportHeight: number }) {
  const id = useTransactionId()
  const data = useAppData()
  const { back } = useLedgerNavigation()
  const transaction = data.transactions.find((item) => item.id === id)
  const returnToDetail = () => back(transactionPath(id))
  if (!transaction) return <NotFoundPage onBack={() => back('/')} />
  return <EditTransactionPage
    key={id}
    transaction={transaction}
    viewportHeight={viewportHeight}
    onCancel={returnToDetail}
    onSaved={async () => {
      await data.reloadTransactions()
      returnToDetail()
    }}
  />
}

function transactionPath(id: string, edit = false) {
  const simpleId = /^[\w-]+$/.test(id)
  const path = `/transactions/${simpleId ? id : 'record'}${edit ? '/edit' : ''}`
  return simpleId ? path : `${path}?${new URLSearchParams({ id })}`
}

function useTransactionId() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  return id === 'record' ? params.get('id') ?? id : id
}

function SettingsRoute() {
  const data = useAppData()
  const { open } = useLedgerNavigation()
  return <SettingsPage onChanged={data.reloadAllData} onOpenTransactions={() => open('/stats/search', { searchFilters: {} })} onOpenSavings={() => open('/funds?tab=savings')} />
}

function OpeningPage() { return <div className="app-boot" role="status" aria-label="记账本正在启动"><div className="app-boot__mark" aria-hidden="true">账</div><div className="app-boot__title">记账本</div></div> }
function LoadingPage({ label }: { label: string }) { return <Center h="100%"><Box ta="center"><Loader color="ink" size="sm" /><Text mt="sm" c="dimmed">{label}</Text></Box></Center> }
function NotFoundPage({ onBack }: { onBack: () => void }) { return <Center h="100%"><Flex direction="column" align="center" gap="sm"><Text c="dimmed">找不到这笔账单</Text><Button variant="subtle" onClick={onBack}>返回</Button></Flex></Center> }
