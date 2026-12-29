import { useMemo, type ReactNode } from 'react'
import { Group, Paper, Stack, Text, UnstyledButton } from '@mantine/core'
import { ChevronRight, MoveRight } from 'lucide-react'
import { BudgetForecast } from '../../components/BudgetForecast'
import { CategoryEmoji } from '../../components/CategoryEmoji'
import { annualReport, monthlyInsights, type difference } from '../../domain/insights'
import type { Transaction, TransactionScope } from '../../domain/transaction'
import type { TransactionSearchFilters } from '../../domain/transactionSearch'
import { formatMoney } from '../../lib/money'
import { changeText, metrics, period, rateText } from './reportFormat'
import { AnnualPoster } from './AnnualPoster'

type ReportProps = {
  transactions: Transaction[]
  today: string
  onSearch: (filters: Partial<TransactionSearchFilters>) => void
}

type MonthProps = ReportProps & {
  scope: TransactionScope
  month: string
  budget?: number
  onOpen: (id: string) => void
  onBudget: () => void
}

function Section({ title, caption, children }: { title: string; caption?: string; children: ReactNode }) {
  return <Paper className="report-section" component="section" aria-label={title} p="md">
    <h2>{title}</h2>
    {caption && <Text size="xs" c="dimmed" mt={4}>{caption}</Text>}
    {children}
  </Paper>
}

function Delta({ value, percent = false, label }: { value: ReturnType<typeof difference> | null; percent?: boolean; label?: string }) {
  if (!value) return <span className="report-muted" data-label={label}>{changeText(value)}</span>
  const { amount } = value
  const sign = amount > 0 ? '+' : amount < 0 ? '−' : ''
  return <span className="report-change" data-direction={Math.sign(amount)} data-label={label}>
    {changeText(value)}
    {percent && value.percent !== null && <small> ({sign}{Math.abs(value.percent).toFixed(1)}%)</small>}
  </span>
}

export function MonthlyInsights({ transactions, month, today, scope, budget, onSearch, onOpen, onBudget }: MonthProps) {
  const { summary, top, previous, lastYear, changes, range, zeroDays, trend, averages } = useMemo(
    () => monthlyInsights(transactions, month, today, scope), [transactions, month, today, scope])
  const label = scope === 'daily' ? '日常消费' : '全部支出'
  const current = today.startsWith(month)
  const filters = { type: 'expense' as const, expenseScope: scope }
  const peak = Math.max(0, ...trend.map(point => point.expense ?? 0))
  const compareLabel = current ? '上月同期' : '上月'
  return <Stack className="reports" gap="sm">
    <Paper className="journal-summary report-hero" p="md">
      <UnstyledButton className="report-link" onClick={() => onSearch({ ...filters, ...range })} aria-label={`查看${month}${label}`}>
        <div>
          <Text size="xs" c="dimmed">{period(range.startDate, range.endDate)} · {label}</Text>
          <strong>¥{formatMoney(summary.expense)}</strong>
        </div>
        <ChevronRight size={18} />
      </UnstyledButton>
      <div className="report-facts">
        <div><span>零消费天数</span><b>{zeroDays === null ? '—' : zeroDays + ' 天'}</b></div>
        {top.length ? <UnstyledButton onClick={() => onOpen(top[0].id)} aria-label="查看最大单笔">
          <span>最大单笔 · {top[0].category}</span><b>{formatMoney(top[0].amount)} ›</b>
        </UnstyledButton> : <div><span>最大单笔</span><b>—</b></div>}
      </div>
      <Text size="xs" c="dimmed">零消费天数按全部支出统计，仅含账本覆盖的日期。</Text>
    </Paper>

    <Section title="消费对比" caption={current ? '按双方共有的天数比较，金额可点开查账。' : '按完整自然月比较，金额可点开查账。'}>
      {[previous, lastYear].map((item, index) => {
        const name = index === 0 ? compareLabel : '去年同期'
        const { current: now, base } = item.ranges
        return <div key={name} className="comparison">
          <Group justify="space-between" gap={4}><b>比{name}</b><Delta value={item.change} percent /></Group>
          {item.change && <div className="compare-values">
            <UnstyledButton onClick={() => onSearch({ ...filters, ...base })}>
              {base.startDate.slice(0, 7)} · 1–{Number(base.endDate.slice(-2))}日<b>{formatMoney(item.prior)}</b>
            </UnstyledButton>
            <MoveRight size={16} />
            <UnstyledButton onClick={() => onSearch({ ...filters, ...now })}>
              {month} · 1–{Number(now.endDate.slice(-2))}日<b>{formatMoney(item.expense)}</b>
            </UnstyledButton>
          </div>}
        </div>
      })}
    </Section>

    {current && <Paper className="report-section" p="md">
      <UnstyledButton className="report-link" onClick={onBudget} aria-label="查看本月预算预测">
        <div><h2>预算预测</h2><BudgetForecast transactions={transactions} today={today} budget={budget} /></div>
        <ChevronRight size={18} />
      </UnstyledButton>
    </Paper>}

    <Section title="分类变化" caption={`按与${compareLabel}的金额差排序，最多显示 3 项。`}>
      {changes.length ? <>
        <div className="change-row report-head"><span>分类</span><span>{compareLabel}</span><span>本期</span><span>变化</span></div>
        {changes.map(({ category, value, prior, change }) => {
          const open = (base: boolean) => onSearch({ ...filters, category, ...(base ? previous.ranges.base : previous.ranges.current) })
          return <div className="change-row report-row" key={category}>
            <UnstyledButton onClick={() => open(false)} aria-label={`查看本期${category}流水`}>{category}</UnstyledButton>
            <UnstyledButton onClick={() => open(true)} aria-label={`查看${compareLabel}${category}流水`}>{formatMoney(prior)}</UnstyledButton>
            <UnstyledButton onClick={() => open(false)}>{formatMoney(value)}</UnstyledButton>
            <Delta value={change} />
          </div>
        })}
      </> : <Text size="sm" mt="xs" c="dimmed">{previous.change ? '各分类金额没有变化' : '暂无对比'}</Text>}
    </Section>

    <Section title="近 12 个月走势" caption={`${trend[0].month} 至 ${month} · ${label}，点柱形查看当月流水。`}>
      <div className="report-trend">
        {trend.map(point => <UnstyledButton key={point.month} disabled={point.expense === null}
          aria-label={`${point.month}${label} ${point.expense === null ? '暂无记录' : formatMoney(point.expense)}`}
          onClick={() => onSearch({ ...filters, ...point.range })}>
          <div>{point.expense === null ? '—' : <i style={{ height: peak ? Math.max(2, point.expense / peak * 94) : 2 }} />}</div>
          {Number(point.month.slice(-2))}
        </UnstyledButton>)}
      </div>
      <Text size="xs" c="dimmed" mt="xs">{trend.some(item => item.expense !== null) ?
        `最高 ${formatMoney(peak)} · 横轴为月份，— 表示无记录` : '暂无记录'}</Text>
    </Section>

    <Section title="日均支出" caption="按自然日计算，含零消费日。周末为周六、周日。">
      <div className="report-facts">
        {averages.map(({ dayType, days, average }) => <UnstyledButton key={dayType} disabled={average === null}
          onClick={() => onSearch({ ...filters, ...range, dayType })}>
          <span>{dayType === 'weekday' ? '周一至周五' : '周末'} · {days} 天</span>
          <b>{average === null ? '—' : formatMoney(average) + ' ›'}</b>
        </UnstyledButton>)}
      </div>
    </Section>

    <Section title="单笔支出 TOP 10" caption={`${month} · ${label}`}>
      {top.map((row, index) => <UnstyledButton className="report-link report-row" key={row.id} onClick={() => onOpen(row.id)}>
        <span className="report-rank">{index + 1}</span><CategoryEmoji category={row.category} size={18} />
        <div className="report-name">
          <b>{row.category}</b><Text size="xs" truncate c="dimmed">{row.occurredAt.slice(5, 10)} {row.note}</Text>
        </div>
        <b>{formatMoney(row.amount)}</b><ChevronRight size={14} />
      </UnstyledButton>)}
      {!top.length && <Text size="sm" mt="xs" c="dimmed">暂无符合范围的支出</Text>}
    </Section>
  </Stack>
}

const directions = { income: 'income', totalExpense: 'expense', actualBalance: 'all' } as const

export function AnnualReport({ transactions, year, today, onSearch, onMonth }: ReportProps & {
  year: string; onMonth: (month: string) => void
}) {
  const report = useMemo(() => annualReport(transactions, year, today), [transactions, year, today])
  const { range, summary, changes, months, categories, ranges } = report
  const current = today.startsWith(year)
  const cutoff = months[0]?.comparedThrough
  const comparisonNote = !current ? '按完整自然月比较全部支出。' :
    cutoff && cutoff < today ? `本月与上月均只比较 1 日至 ${Number(cutoff.slice(-2))} 日的全部支出。` : '本月全部支出与上月同期比较。'
  const wide = changes.some(item => [item.prior, item.current, item.change?.amount].some(value =>
    value != null && formatMoney(value).length > 9))
  const wideMonths = months.some(item => [formatMoney(item.totalExpense), changeText(item.change), rateText(item.rate)]
    .some(value => value.length > 9))
  const balance = formatMoney(summary.actualBalance)
  return <Stack className="reports" gap="sm">
    <Paper className="journal-summary report-hero annual-hero" p="md" style={{ '--digits': balance.length + 1 }}>
      <UnstyledButton className="report-link" onClick={() => onSearch(range)} aria-label="查看年度收支">
        <div>
          <Text size="xs" c="dimmed">{period(range.startDate, range.endDate)} · 实际结余</Text>
          <strong>¥{balance}</strong>
        </div>
        <ChevronRight size={18} />
      </UnstyledButton>
      <div className="report-facts" data-wide={wide}>
        {(['income', 'totalExpense'] as const).map(metric => <UnstyledButton key={metric}
          onClick={() => onSearch({ ...range, type: directions[metric] })}>
          <span>{metrics[metric]}</span><b>{formatMoney(summary[metric])} ›</b>
        </UnstyledButton>)}
      </div>
    </Paper>
    {report.records.length ? <AnnualPoster key={year} report={report} comparisonNote={comparisonNote} /> :
      <Text c="dimmed" size="sm" ta="center">所选年度暂无流水</Text>}
    <Section title="年度同比" caption={current ? `两年均统计至 ${ranges.current.endDate.slice(5)}，按全部收支计算。` : '比较两个完整自然年的收支。'}>
      <div className="annual-comparison" data-wide={wide}>
        <div className="change-row report-head"><span>项目</span><span>上年</span><span>本年</span><span>变化</span></div>
        {changes.map(item => <div key={item.metric} className="change-row report-row">
          <span>{metrics[item.metric]}</span>
          <UnstyledButton data-label="上年" disabled={item.prior === null} aria-label={`查看上年同期${metrics[item.metric]}`} onClick={() => onSearch({ ...ranges.base, type: directions[item.metric] })}>
            {item.prior === null ? '—' : formatMoney(item.prior)}
          </UnstyledButton>
          <UnstyledButton data-label="本年" aria-label={`查看本年同期${metrics[item.metric]}`} onClick={() => onSearch({ ...ranges.current, type: directions[item.metric] })}>{formatMoney(item.current)}</UnstyledButton>
          <Delta value={item.change} label="变化" />
        </div>)}
      </div>
    </Section>
    <Section title="逐月收支" caption={comparisonNote + '点月份查看洞察。'}>
      <div className="annual-comparison" data-wide={wideMonths}>
        <div className="change-row report-head"><span>月份</span><span>全部支出</span><span>环比差额</span><span>储蓄率</span></div>
        {months.map(item => <UnstyledButton className="change-row report-row" key={item.month}
          aria-label={`查看${item.label}消费洞察`} onClick={() => onMonth(item.month)}>
          <b>{item.label} ›</b><span data-label="全部支出">{formatMoney(item.totalExpense)}</span>
          <Delta value={item.change} label="环比差额" />
          <span data-label="储蓄率">{rateText(item.rate)}</span>
        </UnstyledButton>)}
      </div>
      <Text size="xs" c="dimmed" mt="sm">储蓄率为实际结余除以收入，收入为零时显示「—」。专项存取不计入收支。</Text>
    </Section>
    <Section title="主要支出分类" caption="按全年已记支出排序，最多显示 5 项。">
      {categories.slice(0, 5).map(item => <UnstyledButton key={item.category} className="report-link report-row"
        aria-label={`查看年度${item.category}支出`} onClick={() => onSearch({ ...range, type: 'expense', category: item.category })}>
        <CategoryEmoji category={item.category} size={18} />
        <div className="report-name"><b>{item.category}</b>
          <div className="report-track"><i style={{ width: item.amount / summary.totalExpense * 100 + '%' }} /></div>
        </div>
        <b>{formatMoney(item.amount)}</b><ChevronRight size={14} />
      </UnstyledButton>)}
      {!categories.length && <Text mt="sm" size="sm" c="dimmed">暂无支出</Text>}
    </Section>
  </Stack>
}
