import { Check, ChevronDown, Delete } from 'lucide-react'
import { parseAmountExpression, roundMoney } from '../lib/money'

type AmountInputProps = { value: string; onActivateKeyboard: () => void }
type AmountKeyboardProps = { value: string; onChange: (value: string) => void; onSubmit?: () => void; onDismiss?: () => void; disabled?: boolean }

const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'backspace']

export function AmountInput({ value, onActivateKeyboard }: AmountInputProps) {
  const calculated = parseAmountExpression(value)
  const hasExpression = /[+-]/.test(value)

  return (
    <section className="entry-amount">
      <button type="button" aria-label="金额输入区，点击显示数字键盘" onClick={onActivateKeyboard}>
        <span>¥</span>
        <output aria-label={`金额 ${value || '0'}`}>{value || '0'}</output>
      </button>
      {hasExpression && <small>{Number.isFinite(calculated) ? `= ${formatAmount(calculated)}` : '算式未完成'}</small>}
    </section>
  )
}

export function AmountKeyboard({ value, onChange, onSubmit, onDismiss, disabled = false }: AmountKeyboardProps) {
  function press(key: string) {
    if (disabled) return
    if (key === 'backspace') return onChange(value.slice(0, -1))
    if (key === 'equals') {
      const calculated = parseAmountExpression(value)
      if (Number.isFinite(calculated)) onChange(formatAmount(calculated))
      return
    }
    onChange(nextAmountExpression(value, key))
  }

  return (
    <fieldset className="entry-keypad" disabled={disabled} aria-label="金额键盘">
      {onDismiss && <button type="button" className="keypad-dismiss" aria-label="收起数字键盘" onClick={onDismiss}>
        <ChevronDown aria-hidden size={19} />
      </button>}
      <div className="keypad-layout">
        <div className="keypad-numbers">
          {keys.map((key) => (
            <button key={key} type="button" aria-label={key === 'backspace' ? '删除一位' : `输入 ${key}`} onClick={() => press(key)}>
              {key === 'backspace' ? <Delete aria-hidden size={22} /> : key}
            </button>
          ))}
        </div>
        {onSubmit && <div className="keypad-actions">
          <button type="button" aria-label="输入加号" onClick={() => press('+')}>+</button>
          <button type="button" aria-label="输入减号" onClick={() => press('-')}>−</button>
          <button type="button" aria-label="计算金额" onClick={() => press('equals')}>=</button>
          <button type="button" className="keypad-done" onClick={onSubmit}>
            <Check aria-hidden size={17} />{disabled ? '保存中' : '完成'}
          </button>
        </div>}
      </div>
    </fieldset>
  )
}

function nextAmountExpression(current: string, key: string): string {
  if (key === '+' || key === '-') return !current || /[+-]$/.test(current) ? current : `${current}${key}`
  if (key === '.') {
    const term = current.split(/[+-]/).at(-1) ?? ''
    if (term.includes('.')) return current
  }
  const decimal = current.split(/[+-]/).at(-1)?.split('.')[1]
  if (decimal?.length === 2) return current
  if (current === '0' && key !== '.') return key
  return `${current}${key}`
}

function formatAmount(amount: number): string { return String(roundMoney(amount)) }
