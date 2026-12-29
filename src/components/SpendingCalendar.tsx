import { useEffect, useRef, type CSSProperties, type PointerEvent } from 'react'
import { Plus } from 'lucide-react'
import { buildMonthCalendar } from '../domain/calendar'
import type { DailyTransactionGroup } from '../domain/summary'
import type { Transaction } from '../domain/transaction'
import { formatMoney, fromCents } from '../lib/money'
import { TransactionGroups } from './TransactionGroups'

type Props = {
  month: string
  today: string
  selected: string
  groups: DailyTransactionGroup[]
  transactions: Transaction[]
  onSelect: (date: string) => void
  onCreate: (date: string) => void
  onOpen: (id: string) => void
}

function compactAmount(cents: number) {
  const amount = fromCents(cents)
  if (amount >= 1000000000000) return Number((amount / 1000000000000).toFixed(1)) + '万亿'
  if (amount >= 100000000) return Number((amount / 100000000).toFixed(1)) + '亿'
  if (amount >= 10000) return Number((amount / 10000).toFixed(1)) + '万'
  return String(amount)
}

export function SpendingCalendar({ month, today, selected, groups, transactions, onSelect, onCreate, onOpen }: Props) {
  const { days, offset, peak, zeroDays } = buildMonthCalendar(month, today, groups, transactions)
  const selectedGroup = groups.find(group => group.date === selected)
  const press = useRef<{ timer: number; x: number; y: number } | null>(null)
  function cancel() {
    if (press.current) window.clearTimeout(press.current.timer)
    press.current = null
  }
  useEffect(() => cancel, [month])

  function start(event: PointerEvent<HTMLButtonElement>, date: string) {
    cancel()
    if (!event.isPrimary || event.button !== 0 || date > today) return
    press.current = {
      x: event.clientX, y: event.clientY,
      timer: window.setTimeout(() => {
        press.current = null
        onSelect(date)
        onCreate(date)
      }, 550),
    }
  }

  return <>
    <section className="spending-calendar" aria-label="消费日历">
      <div className="calendar-grid">
        {Array.from('日一二三四五六', day => <span key={day}>{day}</span>)}
        {days.map(({ date, group }, index) => {
          const expense = group?.expenseCents ?? 0
          const income = group?.incomeCents ?? 0
          const label = `${date} 收入 ${formatMoney(fromCents(income))} 支出 ${formatMoney(fromCents(expense))}`
          return <button key={date} type="button" aria-label={label} title={label}
            style={{ gridColumnStart: index === 0 ? offset + 1 : undefined,
              '--heat': expense ? `${8 + 24 * Math.sqrt(expense / peak)}%` : '0%' } as CSSProperties}
            aria-pressed={date === selected} aria-current={date === today ? 'date' : undefined}
            disabled={date > today && !group}
            onClick={() => onSelect(date)} onPointerDown={event => start(event, date)}
            onPointerMove={event => {
              const point = press.current
              if (point && Math.hypot(event.clientX - point.x, event.clientY - point.y) > 10) cancel()
            }}
            onPointerUp={cancel} onPointerLeave={cancel} onPointerCancel={cancel}
            onContextMenu={event => event.preventDefault()}>
            <b>{index + 1}</b>
            <small data-type="income">{income ? '+' + compactAmount(income) : ''}</small>
            <small data-type="expense">{expense ? '−' + compactAmount(expense) : ''}</small>
          </button>
        })}
      </div>
      <p>{zeroDays === null ? '暂无可统计的记录' : `零消费 ${zeroDays} 天`} · 仅统计首笔至末笔流水，截止今天</p>
    </section>
    <div className="calendar-selection">
      <strong>{Number(selected.slice(5, 7))}月{Number(selected.slice(-2))}日 · {selectedGroup?.transactions.length ?? 0} 笔</strong>
      {selected <= today && <button type="button" onClick={() => onCreate(selected)}><Plus size={15} />补记</button>}
    </div>
    {selectedGroup ? <TransactionGroups key={selected} groups={[selectedGroup]} onOpen={onOpen} hideDate /> :
      <p className="calendar-empty">这天还没有流水</p>}
  </>
}
