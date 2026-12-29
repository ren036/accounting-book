import { useEffect, useMemo, useRef, useState } from 'react'
import { frequentCategories, recentNotes } from '../domain/categories'
import { useCategories } from '../context/CategoryContext'
import type { BillTemplate, TemplateFields } from '../domain/templates'
import type { EditableTransactionFields, Transaction, TransactionType } from '../domain/transaction'
import { combineDateWithTime, isSupportedOccurredAt, todayInputValue } from '../lib/dates'
import { formatMoney, fromCents, parseAmountExpression, toCents } from '../lib/money'
import { AmountInput, AmountKeyboard } from './AmountInput'
import { CategoryPicker } from './CategoryPicker'
import { Alert, Flex, SegmentedControl, Select, Switch, Textarea } from '@mantine/core'
import { showMessage } from '../ui/feedback'
import { useAsyncAction } from '../hooks/useAsyncAction'
import { CalendarDays, NotebookTabs, PenLine } from 'lucide-react'

type TransactionFormProps = {
  id?: string
  viewportHeight?: number
  initialTransaction?: Transaction
  initialType?: TransactionType
  initialDate?: string
  initialPreset?: TemplateFields
  templates?: BillTemplate[]
  onOpenTemplates?: (date: string) => void
  reminderLabel?: string
  onSubmit: (fields: EditableTransactionFields, continueEntry?: boolean) => Promise<void>
  onSubmittingChange?: (busy: boolean) => void
}

export function TransactionForm({ id = 'transaction-form', viewportHeight = 0, initialTransaction, initialType = 'expense', initialDate, initialPreset, templates = [], onOpenTemplates, reminderLabel, onSubmit, onSubmittingChange }: TransactionFormProps) {
  const initialFields = initialTransaction ?? initialPreset
  const options = useCategories()
  const defaultCategoryByType = { expense: options.expense[0], income: options.income[0] }
  const [type, setType] = useState<TransactionType>(initialFields?.type ?? initialType)
  const [amount, setAmount] = useState(initialFields ? String(initialFields.amount) : '')
  const [selectedCategories, setSelectedCategories] = useState(() => initialFields
    ? { ...defaultCategoryByType, [initialFields.type]: initialFields.category }
    : defaultCategoryByType)
  const category = selectedCategories[type]
  const [note, setNote] = useState(initialFields?.note ?? '')
  const [occurredAt, setOccurredAt] = useState(initialTransaction?.occurredAt.slice(0, 10) ?? initialDate ?? todayInputValue())
  const [includeInBudget, setIncludeInBudget] = useState(initialFields?.type !== 'expense' || initialFields.includeInBudget !== false)
  const [showAmountKeyboard, setShowAmountKeyboard] = useState(true)
  const [continueEntry, setContinueEntry] = useState(false)
  const { busy, run } = useAsyncAction()
  useEffect(() => { onSubmittingChange?.(busy) }, [busy, onSubmittingChange])
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)
  const focusedFieldRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)

  const defaultCategories = options[type]
  const categories = defaultCategories.includes(category) ? defaultCategories : [category, ...defaultCategories]
  const today = todayInputValue()
  const frequent = useMemo(() => frequentCategories(options.transactions, type, defaultCategories, today),
    [options.transactions, type, defaultCategories, today])
  const notes = useMemo(() => recentNotes(options.transactions, type, category), [options.transactions, type, category])
  const originalDate = initialTransaction?.occurredAt.slice(0, 10) ?? ''
  const maxDate = originalDate > today ? originalDate : today

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return

    const cents = toCents(parseAmountExpression(amount))
    if (!Number.isSafeInteger(cents) || cents <= 0) {
      showMessage('请输入大于 0 的金额')
      return
    }

    if (!isSupportedOccurredAt(occurredAt) || occurredAt > maxDate) return showMessage('请选择有效日期')
    const fields = {
      type,
      amount: fromCents(cents),
      category,
      note: note.trim(),
      occurredAt: combineDateWithTime(occurredAt, initialTransaction?.occurredAt),
      includeInBudget: type === 'expense' && includeInBudget
    }

    const saved = await run(() => onSubmit(fields, !initialTransaction && !reminderLabel && continueEntry))
    if (saved && !initialTransaction) {
      setAmount('')
      setNote('')
      setSelectedCategories(defaultCategoryByType)
      setShowAmountKeyboard(true)
    }
  }

  function applyTemplate(id: string | null) {
    const selected = templates.find((template) => template.id === id)
    if (!selected) return
    setType(selected.type)
    setAmount(String(selected.amount))
    setSelectedCategories((previous) => ({ ...previous, [selected.type]: selected.category }))
    setNote(selected.note)
    setIncludeInBudget(selected.type !== 'expense' || selected.includeInBudget)
  }

  function showKeyboard() {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    setShowAmountKeyboard(true)
  }

  function handleNativeFieldFocus(event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) {
    focusedFieldRef.current = event.currentTarget
    setShowAmountKeyboard(false)
  }

  function handleNativeFieldBlur() {
    focusedFieldRef.current = null
  }

  useEffect(() => {
    const container = scrollContainerRef.current
    const field = focusedFieldRef.current
    if (!container || !field || showAmountKeyboard) return

    const animationFrame = requestAnimationFrame(() => {
      const card = field.closest('label') ?? field
      const containerRect = container.getBoundingClientRect()
      const cardRect = card.getBoundingClientRect()
      const edgeSpacing = 12

      if (cardRect.bottom > containerRect.bottom - edgeSpacing) {
        container.scrollTop += cardRect.bottom - containerRect.bottom + edgeSpacing
      } else if (cardRect.top < containerRect.top + edgeSpacing) {
        container.scrollTop -= containerRect.top - cardRect.top + edgeSpacing
      }
    })

    return () => cancelAnimationFrame(animationFrame)
  }, [showAmountKeyboard, viewportHeight])

  return (
    <Flex component="form" id={id} direction="column" h="100%" mih={0} style={{ overflow: 'hidden' }} onSubmit={handleSubmit}>
      <div className="entry-toolbar" data-type={type}>
        <SegmentedControl
          disabled={busy}
          value={type}
          aria-label="收支类型"
          data={[{ label: '支出', value: 'expense' }, { label: '收入', value: 'income' }]}
          onChange={(value) => setType(value as TransactionType)}
        />
        {onOpenTemplates && <button type="button" disabled={busy} onClick={() => onOpenTemplates(occurredAt)}>
          <NotebookTabs size={16} aria-hidden />{templates.length ? '管理模板' : '账单模板'}
        </button>}
      </div>

      <div className="entry-scroll" ref={scrollContainerRef}>
        {reminderLabel && <Alert color="orange" variant="light" p="xs">{reminderLabel}</Alert>}
        {!initialTransaction && !reminderLabel && templates.length > 0 && <Select
          size="sm"
          aria-label="套用账单模板"
          placeholder="套用账单模板"
          value={null}
          data={templates.map((template) => ({ value: template.id, label: `${template.name} · ${template.type === 'income' ? '收入' : '支出'} ${formatMoney(template.amount)}` }))}
          disabled={busy}
          onChange={applyTemplate}
        />}
        <AmountInput value={amount} onActivateKeyboard={showKeyboard} />
        {!initialTransaction && frequent.length > 0 && <div className="entry-shortcuts" role="group" aria-label="最近 30 天常用分类">
          常用
          {frequent.map(name => <button type="button" key={name} disabled={busy} aria-pressed={category === name}
            onClick={() => setSelectedCategories({ ...selectedCategories, [type]: name })}>{name}</button>)}
        </div>}

        <CategoryPicker disabled={busy} categories={categories} value={category} onChange={(value) => setSelectedCategories({ ...selectedCategories, [type]: value })} />

        <section className="entry-fields">
          <label className="entry-field">
            <CalendarDays size={17} aria-hidden />日期
            <input disabled={busy} type="date" value={occurredAt} max={maxDate} onFocus={handleNativeFieldFocus} onBlur={handleNativeFieldBlur} onChange={(event) => setOccurredAt(event.target.value)} />
          </label>
          <div className="entry-field">
            <label htmlFor={`${id}-note`}><PenLine size={17} aria-hidden />备注</label>
            <Textarea id={`${id}-note`} flex={1} miw={0} variant="unstyled" placeholder="添加备注" disabled={busy} value={note} autosize minRows={1} maxRows={3} onFocus={handleNativeFieldFocus} onBlur={handleNativeFieldBlur} onChange={(event) => setNote(event.target.value)} />
          </div>
          {notes.length > 0 && <div className="entry-shortcuts" role="group" aria-label="快捷备注">
            {notes.map(text => <button type="button" key={text} title={text} disabled={busy} aria-pressed={note === text}
              onClick={() => setNote(text)}>{text}</button>)}
          </div>}
          {type === 'expense' && (
            <Switch
              disabled={busy}
              checked={includeInBudget}
              onChange={(event) => setIncludeInBudget(event.currentTarget.checked)}
              aria-label="计入日常消费"
              label="计入日常消费"
              description="关闭后仍会记账并减少可支配金额，但不进入日常消费和预算"
              labelPosition="left"
            />
          )}
          {!initialTransaction && !reminderLabel && <Switch disabled={busy} label="保存后继续记账" labelPosition="left" checked={continueEntry} onChange={(event) => setContinueEntry(event.currentTarget.checked)} />}
        </section>
      </div>

      {showAmountKeyboard && (
        <AmountKeyboard
          disabled={busy}
          value={amount}
          onChange={setAmount}
          onDismiss={() => setShowAmountKeyboard(false)}
          onSubmit={() => document.getElementById(id)?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))}
        />
      )}
    </Flex>
  )
}
