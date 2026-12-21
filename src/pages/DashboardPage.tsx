import { useRef, useState, type CSSProperties } from 'react'
import { Menu } from '@mantine/core'
import { LedgerLandscape } from '../components/LedgerLandscape'
import { TransactionGroups } from '../components/TransactionGroups'
import { groupMonthTransactionsByDay, summarizeMonth } from '../domain/summary'
import type { Transaction, TransactionScope, TransactionType } from '../domain/transaction'
import type { MonthlyBudget } from '../domain/budget'
import { summarizeBudgetSpending } from '../domain/budget'
import { currentMonth, shiftMonth } from '../lib/dates'
import { formatMoney, formatPrivateMoney } from '../lib/money'
import { BookMarked, CalendarDays, ChevronRight, Eye, EyeOff, ImagePlus, Plus, Repeat2, RotateCcw, Search, ChartPie } from 'lucide-react'
import { showMessage } from '../ui/feedback'
import { PageLayout } from '../ui/layout'
import { ImageCropModal } from '../components/ImageCropModal'
import { useAsyncAction } from '../hooks/useAsyncAction'

type DashboardPageProps = {
  transactions: Transaction[]
  budgets: MonthlyBudget[]
  categoryBudgetCount: number
  balanceCardBackground: string | null
  disposableBalance: number
  totalSavings: number
  savingsAmountsHidden: boolean
  dueBillCount: number
  onToggleAmountsHidden: () => Promise<void>
  onOpen: (id: string) => void
  onCreate: () => void
  onOpenBudget: () => void
  onOpenSavings: () => void
  onOpenMonth: (month: string, type: TransactionType, scope: TransactionScope) => void
  onOpenSearch: () => void
  onOpenTemplates: () => void
  onBalanceCardBackgroundChange: (value: string | null) => Promise<void>
}

export function DashboardPage({ transactions, budgets, categoryBudgetCount, balanceCardBackground, disposableBalance, totalSavings, savingsAmountsHidden, dueBillCount, onToggleAmountsHidden, onOpen, onCreate, onOpenBudget, onOpenSavings, onOpenMonth, onOpenSearch, onOpenTemplates, onBalanceCardBackgroundChange }: DashboardPageProps) {
  const { busy, run } = useAsyncAction()
  const backgroundInputRef = useRef<HTMLInputElement | null>(null)
  const balanceCardRef = useRef<HTMLDivElement | null>(null)
  const [pendingBackground, setPendingBackground] = useState<{ source: string; aspectRatio: number } | null>(null)
  const month = currentMonth()
  const previousMonth = shiftMonth(month, -1)
  const previousMonthBalance = summarizeMonth(transactions, previousMonth).balance
  const balanceText = formatPrivateMoney(disposableBalance, savingsAmountsHidden)
  const previousMonthBalanceText = formatPrivateMoney(previousMonthBalance, savingsAmountsHidden)
  const summary = summarizeMonth(transactions, month)
  const dailyExpense = summary.dailyExpense
  const budget = budgets.find((item) => item.month === month)
  const budgetProgress = budget ? summarizeBudgetSpending(dailyExpense, budget.amount) : null
  const groups = groupMonthTransactionsByDay(transactions, month)
  const budgetBarPercentage = budgetProgress ? Math.min(Math.max(budgetProgress.percentage, 0), 100) : 0
  const budgetExceeded = Boolean(budgetProgress && budgetProgress.percentage > 100)
  const transactionCount = groups.reduce((count, group) => count + group.transactions.length, 0)

  async function handleBackgroundFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      showMessage('请选择图片文件')
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      showMessage('图片不能超过 8MB')
      return
    }

    try {
      const source = await readFileAsDataUrl(file)
      const card = balanceCardRef.current?.getBoundingClientRect()
      setPendingBackground({ source, aspectRatio: card && card.height > 0 ? card.width / card.height : 2 })
    } catch {
      showMessage('读取图片失败，请重试')
    }
  }

  function handleBackgroundButton() {
    backgroundInputRef.current?.click()
  }

  async function handleResetBackground() {
    await onBalanceCardBackgroundChange(null)
    showMessage('已恢复默认背景')
  }

  const metrics = [
    { label: '收入', amount: formatMoney(summary.income), tone: 'income', open: () => onOpenMonth(month, 'income', 'all') },
    { label: '总支出', amount: formatMoney(summary.expense), tone: 'expense', open: () => onOpenMonth(month, 'expense', 'all') },
    { label: '日常消费', amount: formatMoney(dailyExpense), open: () => onOpenMonth(month, 'expense', 'daily') },
    { label: '储蓄', amount: formatPrivateMoney(totalSavings, savingsAmountsHidden), open: onOpenSavings },
  ]
  const monthNumber = Number(month.slice(5))
  return (
    <div className="journal journal-home">
      <PageLayout gap="md" headerGap="sm" contentGap="xs" header={<>
        <header className="journal-header">
          <h1><BookMarked size={24} strokeWidth={1.8} />我的账本</h1>
          <time dateTime={month}><CalendarDays size={16} />{month.slice(0, 4)}年{monthNumber}月</time>
        </header>
        <div ref={balanceCardRef} className="ledger-surface" data-custom={Boolean(balanceCardBackground)}
          style={balanceCardBackground ? { backgroundImage: `linear-gradient(#201a14a6, #201a148c), url(${JSON.stringify(balanceCardBackground)})` } : undefined}>
          <div className="cover-main">
            {!balanceCardBackground && <LedgerLandscape />}
            <div className="cover-tools">
              <button type="button" aria-label="查看可支配余额与储蓄" onClick={onOpenSavings}>可支配余额</button>
              <button type="button" disabled={busy} aria-label={savingsAmountsHidden ? '显示余额和储蓄金额' : '隐藏余额和储蓄金额'} onClick={() => void run(onToggleAmountsHidden)}>
                {savingsAmountsHidden ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
              <Menu position="bottom-end" shadow="md">
                <Menu.Target>
                  <button type="button" className="cover-choose" aria-label="封面" title="封面"><ImagePlus size={17} /></button>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item leftSection={<ImagePlus size={15} />} onClick={handleBackgroundButton}>更换背景</Menu.Item>
                  <Menu.Item leftSection={<RotateCcw size={15} />} disabled={!balanceCardBackground || busy} onClick={() => void run(handleResetBackground)}>恢复默认</Menu.Item>
                </Menu.Dropdown>
              </Menu>
            </div>
            <button type="button" className="cover-balance" onClick={onOpenSavings} style={{ '--digits': balanceText.length } as CSSProperties}>
              <span>¥</span>{balanceText}
            </button>
            <button type="button" className="cover-previous" aria-label={`查看上月结余 ${previousMonthBalanceText}`} onClick={() => onOpenMonth(previousMonth, 'expense', 'all')}>
              上月结余 <b>{previousMonthBalanceText}</b><ChevronRight size={13} />
            </button>
          </div>
          <div className="cover-metrics" data-long={metrics.some(({ amount }) => amount.length > 9)}>
            {metrics.map(({ label, amount, tone, open }) => (
              <button key={label} type="button" aria-label={label === '储蓄' ? `查看储蓄 ${amount}` : `查看本月${label} ${amount}`} onClick={open}>
                <span>{label}</span> <b data-tone={tone} style={{ '--digits': amount.length } as CSSProperties}>{amount}</b>
              </button>
            ))}
          </div>
        </div>
        <input ref={backgroundInputRef} hidden type="file" accept="image/*" onChange={handleBackgroundFile} />
        {pendingBackground && <ImageCropModal
          key={pendingBackground.source}
          source={pendingBackground.source}
          aspectRatio={pendingBackground.aspectRatio}
          onClose={() => setPendingBackground(null)}
          onSave={async (value) => {
            await onBalanceCardBackgroundChange(value)
            showMessage('背景已更新')
          }}
        />}
        <button type="button" className="journal-budget" onClick={onOpenBudget} data-exceeded={budgetExceeded}>
          <span className="budget-icon"><ChartPie size={19} /></span>
          <span className="budget-summary">
            <strong>本月预算</strong>
            {budget && budgetProgress && <small>已用 {formatMoney(budgetProgress.spent)} / {formatMoney(budget.amount)}</small>}
            {!budget && categoryBudgetCount > 0 && <small>已设置 {categoryBudgetCount} 项分类预算</small>}
          </span>
          <span className="budget-link">
            {budgetProgress ? `${budgetExceeded ? '超出' : '剩余'} ${formatMoney(Math.abs(budgetProgress.remaining))}` : categoryBudgetCount ? '查看' : '去设置'}
            <ChevronRight size={16} />
          </span>
          {budgetProgress && <span className="budget-meter">
            <span className="budget-track"><span style={{ width: `${budgetBarPercentage}%` }} /></span>
            {budgetProgress.percentage.toFixed(0)}%
          </span>}
        </button>
        {dueBillCount > 0 && <button type="button" className="journal-reminders" onClick={onOpenTemplates}>
          <Repeat2 size={16} aria-hidden />周期账单 · {dueBillCount} 项待确认<ChevronRight size={16} />
        </button>}
      </>}>
        <div className="journal-list-heading">
          <h2>{monthNumber}月流水</h2><span>{transactionCount} 笔</span>
          <button type="button" onClick={onOpenSearch}><Search size={17} />搜索</button>
        </div>
        {groups.length ? <TransactionGroups groups={groups} onOpen={onOpen} /> : (
          <div className="journal-empty">
            <img src="/ledger-notes.svg" alt="" width="156" height="98" />
            <h3>本月暂无流水</h3>
            <p>记下的收支会出现在这里</p>
            <button type="button" onClick={onCreate}><Plus size={17} />记一笔</button>
          </div>
        )}
      </PageLayout>
    </div>
  )
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
}
