import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { useLocation } from 'react-router-dom'
import { DashboardHeader } from '../components/DashboardHeader'
import { SpendingCalendar } from '../components/SpendingCalendar'
import { useHorizontalSwipe } from '../hooks/useHorizontalSwipe'
import { usePageState } from '../context/PageStateContext'
import { LedgerLandscape } from '../components/LedgerLandscape'
import { TransactionGroups } from '../components/TransactionGroups'
import { groupMonthTransactionsByDay, summarizeMonth } from '../domain/summary'
import type { Transaction, TransactionScope, TransactionType } from '../domain/transaction'
import type { MonthlyBudget } from '../domain/budget'
import { summarizeBudgetSpending } from '../domain/budget'
import { shiftMonth } from '../lib/dates'
import { formatMoney, formatPrivateMoney } from '../lib/money'
import { Archive, CalendarDays, List, X, ChevronRight, Eye, EyeOff, Plus, Repeat2, ChartPie } from 'lucide-react'
import { PageLayout } from '../ui/layout'
import { RollingAmount } from '../ui/display'
import { useAsyncAction } from '../hooks/useAsyncAction'

type DashboardPageProps = {
  month: string
  today: string
  onCreateAt: (date: string) => void
  onChangeMonth: (month: string) => void
  transactions: Transaction[]
  budgets: MonthlyBudget[]
  categoryBudgetCount: number
  disposableBalance: number
  totalSavings: number
  savingsAmountsHidden: boolean
  dueBillCount: number
  backupDue: boolean
  onOpenBackup: () => void
  onDismissBackup: () => void
  onToggleAmountsHidden: () => Promise<void>
  onOpen: (id: string) => void
  onCreate: () => void
  onOpenBudget: () => void
  onOpenSavings: () => void
  onOpenMonth: (month: string, type: TransactionType, scope: TransactionScope) => void
  onOpenSearch: () => void
  onOpenTemplates: () => void
}

export function DashboardPage({
  month, today, onCreateAt, onChangeMonth, transactions, budgets, categoryBudgetCount, disposableBalance, totalSavings,
  savingsAmountsHidden, dueBillCount, backupDue, onOpenBackup, onDismissBackup, onToggleAmountsHidden,
  onOpen, onCreate, onOpenBudget, onOpenSavings, onOpenMonth, onOpenSearch, onOpenTemplates,
}: DashboardPageProps) {
  const { busy, run } = useAsyncAction()
  const coverRef = useRef<HTMLDivElement>(null)
  const { key } = useLocation()
  const currentMonth = today.slice(0, 7)
  const [calendar, setCalendar] = usePageState('dashboard-calendar', false)
  const [date, setDate] = usePageState('dashboard-date', '')
  const listHeading = useRef<HTMLDivElement>(null)
  const previousView = useRef({ calendar, month })
  useLayoutEffect(() => {
    const previous = previousView.current
    // Only focus the calendar on an explicit change. Returning from a bill restores the prior scroll.
    if (calendar && (!previous.calendar || previous.month !== month)) {
      listHeading.current?.scrollIntoView?.({ block: 'start' })
    }
    previousView.current = { calendar, month }
  }, [calendar, month])
  const swipe = useHorizontalSwipe(direction => {
    const next = shiftMonth(month, direction === 'left' ? 1 : -1)
    if (next >= '0001-01' && next <= currentMonth) onChangeMonth(next)
  })
  const isCurrent = month === currentMonth
  const monthNumber = Number(month.slice(5))
  const period = isCurrent ? '本月' : `${monthNumber}月`
  const previousMonth = shiftMonth(month, -1)
  const previousMonthBalance = summarizeMonth(transactions, previousMonth).actualBalance
  const balanceText = formatPrivateMoney(disposableBalance, savingsAmountsHidden)
  const previousMonthBalanceText = formatPrivateMoney(previousMonthBalance, savingsAmountsHidden)
  const summary = summarizeMonth(transactions, month)
  const dailyExpense = summary.dailyExpense
  const budget = budgets.find((item) => item.month === month)
  const budgetProgress = budget ? summarizeBudgetSpending(dailyExpense, budget.amount) : null
  const groups = groupMonthTransactionsByDay(transactions, month)
  const selected = date.startsWith(month) ? date : isCurrent ? today : groups[0]?.date ?? month + '-01'
  const budgetBarPercentage = budgetProgress ? Math.min(Math.max(budgetProgress.percentage, 0), 100) : 0
  const budgetExceeded = Boolean(budgetProgress && budgetProgress.remaining < 0)
  const transactionCount = groups.reduce((count, group) => count + group.transactions.length, 0)

  const metrics = [
    { label: '收入', amount: formatMoney(summary.income), tone: 'income', open: () => onOpenMonth(month, 'income', 'all') },
    { label: '总支出', amount: formatMoney(summary.expense), tone: 'expense', open: () => onOpenMonth(month, 'expense', 'all') },
    { label: '日常消费', amount: formatMoney(dailyExpense), open: () => onOpenMonth(month, 'expense', 'daily') },
    { label: '储蓄', amount: formatPrivateMoney(totalSavings, savingsAmountsHidden), open: onOpenSavings },
  ]
  return (
    <div className="journal journal-home">
      <PageLayout gap="xs" paddingTop="xs" contentGap="xs" scrollId={`dashboard:${key}:${month}`} header={
        <div className="month-swipe" {...swipe}>
          <DashboardHeader month={month} currentMonth={currentMonth} balanceText={balanceText} coverRef={coverRef}
            onChangeMonth={onChangeMonth} onOpenSearch={onOpenSearch} />
        </div>
      }>
        <div className="ledger-surface" {...swipe}>
          <div className="cover-main" ref={coverRef}>
            <LedgerLandscape />
            <div className="cover-tools">
              <button type="button" aria-label="查看可支配余额与储蓄" onClick={onOpenSavings}>{isCurrent ? '可支配余额' : '当前可支配余额'}</button>
              <button type="button" disabled={busy} aria-label={savingsAmountsHidden ? '显示余额和储蓄金额' : '隐藏余额和储蓄金额'} onClick={() => void run(onToggleAmountsHidden)}>
                {savingsAmountsHidden ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            <button type="button" className="cover-balance" onClick={onOpenSavings} style={{ '--digits': balanceText.length } as CSSProperties}>
              <span>¥</span><RollingAmount slot="balance" value={balanceText} hidden={savingsAmountsHidden} />
            </button>
            <button type="button" className="cover-previous" aria-label={`查看上月结余 ${previousMonthBalanceText}`} onClick={() => onOpenMonth(previousMonth, 'expense', 'all')}>
              上月结余 <b>{previousMonthBalanceText}</b><ChevronRight size={13} />
            </button>
          </div>
          <div className="cover-metrics" data-long={metrics.some(({ amount }) => amount.length > 9)}>
            {metrics.map(({ label, amount, tone, open }) => (
              <button key={label} type="button" aria-label={label === '储蓄' ? `查看储蓄 ${amount}` : `查看${period}${label} ${amount}`} onClick={open}>
                <span>{label}</span> <b data-tone={tone} style={{ '--digits': amount.length } as CSSProperties}>
                  <RollingAmount slot={label} value={amount} hidden={savingsAmountsHidden} />
                </b>
              </button>
            ))}
          </div>
        </div>
        <button type="button" className="journal-budget" onClick={onOpenBudget} data-exceeded={budgetExceeded}
          title={budget && budgetProgress ? `已用 ${formatMoney(budgetProgress.spent)} / ${formatMoney(budget.amount)}` : undefined}>
          <strong><ChartPie size={17} />{period}预算</strong>
          {budgetProgress ? <span className="budget-meter">
            <span className="budget-track"><span style={{ width: `${budgetBarPercentage}%` }} /></span>
            {budgetProgress.percentage > 999 ? '>999%' : `${budgetProgress.percentage.toFixed(0)}%`}
          </span> : <span className="budget-categories">{categoryBudgetCount > 0 && `${categoryBudgetCount} 项分类预算`}</span>}
          <span className="budget-link">
            {budgetProgress ? `${budgetExceeded ? '超出' : '剩余'} ${formatMoney(Math.abs(budgetProgress.remaining))}` : categoryBudgetCount ? '查看' : '去设置'}
            <ChevronRight size={16} />
          </span>
        </button>
        {dueBillCount > 0 && <button type="button" className="journal-reminders" onClick={onOpenTemplates}>
          <Repeat2 size={16} aria-hidden />周期账单 · {dueBillCount} 项待确认<ChevronRight size={16} />
        </button>}
        <div className="journal-list-heading" ref={listHeading}>
          <h2>{monthNumber}月{calendar ? '日历' : '流水'}</h2><span>{transactionCount} 笔</span>
          {backupDue && <div className="backup-notice">
            <button type="button" onClick={onOpenBackup} aria-label="建议备份账本 · 去导出 JSON"><Archive size={14} />建议备份</button>
            <button type="button" onClick={onDismissBackup} aria-label="关闭备份提醒"><X size={15} /></button>
          </div>}
          <button type="button" className="calendar-switch" onClick={() => setCalendar(!calendar)}>
            {calendar ? <><List size={15} />流水</> : <><CalendarDays size={15} />日历</>}
          </button>
        </div>
        {calendar ? <SpendingCalendar month={month} today={today} groups={groups} transactions={transactions}
          selected={selected} onSelect={setDate} onCreate={onCreateAt} onOpen={onOpen} /> :
          groups.length ? <TransactionGroups key={month} groups={groups} onOpen={onOpen} /> : (
          <div className="journal-empty">
            <img src="/ledger-notes.svg" alt="" width="156" height="98" />
            <h3>{period}暂无流水</h3>
            <p>记下的收支会出现在这里</p>
            <button type="button" onClick={onCreate}><Plus size={17} />记一笔</button>
          </div>
        )}
      </PageLayout>
    </div>
  )
}
