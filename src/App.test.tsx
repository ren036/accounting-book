// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MantineProvider } from '@mantine/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import type { Transaction } from './domain/transaction'
import { createGeneralSavingsBucket } from './domain/savings'
import { serializeBackup } from './lib/backup'
import { getBackupStatus, importBackupData, saveTransaction } from './lib/db'

const transactions: Transaction[] = [
  { id: 'meal', type: 'expense', amount: 25, category: '餐饮', note: '日常午餐', occurredAt: '2026-11-10', includeInBudget: true },
  { id: 'trip', type: 'expense', amount: 200, category: '旅行', note: '本月酒店', occurredAt: '2026-11-11', includeInBudget: false },
  { id: ' 旧账单/..%2F? ', type: 'expense', amount: 300, category: '旅行', note: '上月酒店', occurredAt: '2026-10-11', includeInBudget: false },
  { id: 'salary', type: 'income', amount: 1000, category: '工资', note: '本月薪资', occurredAt: '2026-11-12', includeInBudget: false },
]
const reloadTransactions = vi.fn().mockResolvedValue(undefined)
const reloadAllData = vi.fn().mockResolvedValue(undefined)

vi.mock('./context/AppDataContext', () => ({
  AppDataProvider: ({ children }: { children: React.ReactNode }) => children,
  useAppData: () => ({ transactions, budgets: [], savingsBuckets: [], savingsMovements: [], openingDisposableBalance: 0, reloadTransactions, reloadAllData }),
}))
vi.mock('./components/PwaUpdatePrompt', () => ({ PwaUpdatePrompt: () => null }))
vi.mock('./lib/db', async (importOriginal) => ({
  ...await importOriginal<typeof import('./lib/db')>(),
  saveTransaction: vi.fn().mockResolvedValue(undefined),
  importBackupData: vi.fn().mockResolvedValue(undefined),
  getBackupStatus: vi.fn(),
}))

let root: Root
let container: HTMLDivElement

beforeEach(async () => {
  vi.clearAllMocks()
  vi.mocked(getBackupStatus).mockResolvedValue({ lastExportAt: null, changes: 0 })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 20, 12))
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Object.defineProperty(document, 'fonts', { configurable: true, value: new EventTarget() })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 320, 192))
  window.history.replaceState(null, '', '/')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await Promise.all([import('./pages/StatsPage'), import('./pages/MonthTransactionsPage'), import('./pages/TransactionSearchPage'), import('./pages/SettingsPage')])
  await act(async () => root.render(<MantineProvider env="test"><App /></MantineProvider>))
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function openButton(text: string) {
  const label = [...container.querySelectorAll('button p')].find((item) => item.textContent === text)!
  const button = label.closest('button')!
  await act(async () => button.click())
}

async function selectOption(text: string) {
  const label = [...container.querySelectorAll('label')].find((item) => item.textContent === text)!
  await act(async () => label.click())
}

function action(label: string) {
  const button = [...document.body.querySelectorAll('button')].find((item) => (item.getAttribute('aria-label') ?? item.textContent) === label)
  expect(button, `找不到按钮「${label}」`).toBeDefined()
  return button!
}

async function clickAction(label: string) {
  await act(async () => action(label).click())
}

async function popAfterClick(label: string) {
  await act(async () => {
    const popped = new Promise<void>((resolve) => window.addEventListener('popstate', () => resolve(), { once: true }))
    action(label).click()
    await popped
  })
}

async function setInput(selector: string, value: string) {
  const input = container.querySelector<HTMLInputElement>(selector)!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('daily expense scope', () => {
  it('shows both amounts on the dashboard without changing the actual balance or hiding transactions', () => {
    const cover = container.querySelector('.ledger-surface')!
    expect(cover.textContent).toContain('日常消费 25.00')
    expect(cover.textContent).toContain('总支出 225.00')
    expect(cover.textContent).toContain('475.00')
    expect(container.querySelector('.page-layout__content')!.textContent).toContain('本月酒店')
  })

  it('carries the scope between statistics and month details and keeps income available', async () => {
    await openButton('统计')
    expect(container.textContent).toContain('总收入1000.00日常消费25.00')
    expect(container.textContent).toContain('10月收入0.00日常消费0.00实际结余-300.00')
    await openButton('11月')
    expect(container.textContent).toContain('收入1000.00日常消费25.00')
    expect(container.textContent).toContain('日常消费分类')
    expect(container.textContent).toContain('日常午餐')
    expect(container.textContent).not.toContain('旅行')
    expect(container.textContent).not.toContain('本月酒店')

    await selectOption('收入')
    expect(container.textContent).toContain('本月薪资')
    await selectOption('支出')
    await selectOption('全部支出')
    expect(container.textContent).toContain('收入1000.00总支出225.00实际结余775.00')
    expect(container.textContent).toContain('旅行')
    expect(container.textContent).toContain('本月酒店')

    await openButton('统计')
    expect(container.textContent).toContain('总收入1000.00总支出525.00')
  })
})

describe('monthly surplus', () => {
  it('opens last month from the homepage with its full expenses, including non-daily transactions', async () => {
    await clickAction('查看上月结余 -300.00')
    expect(window.location.pathname).toBe('/stats/month/2026-10')
    expect(container.textContent).toContain('收入0.00总支出300.00实际结余-300.00')
    expect(container.textContent).toContain('上月酒店')

    await selectOption('日常消费')
    expect(container.textContent).toContain('日常消费0.00日常结余0.00实际结余-300.00')
    expect(container.textContent).not.toContain('上月酒店')
  })

  it('lists actual surplus for all elapsed months, including months without bills', async () => {
    await openButton('统计')
    expect(container.textContent).toContain('11月收入1000.00日常消费25.00实际结余775.00')
    expect(container.textContent).toContain('9月收入0.00日常消费0.00实际结余0.00')
    expect(container.textContent).toContain('1月收入0.00日常消费0.00实际结余0.00')
    expect(container.textContent).not.toContain('12月收入')

    await selectOption('全部支出')
    expect(container.textContent).toContain('11月收入1000.00支出225.00实际结余775.00')
  })

  it('uses December of the previous year when opened in January', async () => {
    vi.setSystemTime(new Date(2027, 0, 10, 12))
    await act(async () => root.render(<MantineProvider env="test"><App /></MantineProvider>))
    await clickAction('查看上月结余 0.00')
    expect(window.location.pathname).toBe('/stats/month/2026-12')
    expect(container.textContent).toContain('收入0.00总支出0.00实际结余0.00')
  })
})

describe('linked ledger workflows', () => {
  it('opens and edits an imported ID containing characters reserved in URLs without changing its identity', async () => {
    await clickAction('查看上月结余 -300.00')
    await act(async () => container.querySelector<HTMLButtonElement>('.transaction-row')!.click())
    expect(container.textContent).toContain('上月酒店')
    await clickAction('编辑')
    await popAfterClick('保存')
    expect(saveTransaction).toHaveBeenCalledWith(expect.objectContaining({ id: ' 旧账单/..%2F? ' }))
    expect(container.textContent).toContain('账单详情')
  })

  it('opens each dashboard spending total with its own scope and transfers the month search', async () => {
    await clickAction('查看本月总支出 225.00')
    expect(container.textContent).toContain('本月酒店')
    await popAfterClick('返回')
    await clickAction('查看本月日常消费 25.00')
    expect(container.textContent).not.toContain('本月酒店')
    await clickAction('搜索')
    await setInput('input[type="search"]', '午餐')
    await clickAction('筛选本月')
    expect(container.querySelector('input[type="search"]')).toHaveProperty('value', '午餐')
    expect(container.textContent).toContain('2026-11-01 至 2026-11-30')
    expect(container.textContent).toContain('找到 1 笔')
    await popAfterClick('返回')
    expect(container.querySelector('input[type="search"]')).toHaveProperty('value', '午餐')
  })

  it('opens chart categories as searches and returns through the edited detail with filters intact', async () => {
    await openButton('统计')
    await clickAction('查看餐饮账单')
    expect(container.textContent).toContain('2026年 · 支出 · 支出仅含日常消费 · 餐饮')
    await setInput('input[type="search"]', '午餐')
    await act(async () => container.querySelector<HTMLButtonElement>('.transaction-row')!.click())
    expect(container.querySelector('[aria-current="page"]')?.textContent).toBe('统计')
    await clickAction('编辑')
    await popAfterClick('保存')
    expect(saveTransaction).toHaveBeenCalledWith(expect.objectContaining({ id: 'meal', note: '日常午餐' }))
    expect(reloadTransactions).toHaveBeenCalledTimes(1)
    expect(container.textContent).toContain('账单详情')
    await popAfterClick('返回')
    expect(container.querySelector('input[type="search"]')).toHaveProperty('value', '午餐')
    expect(container.textContent).toContain('找到 1 笔')
    await popAfterClick('返回')
    expect(container.textContent).toContain('统计分析')
  })

  it('keeps the budget month and tab on return and always opens the daily spending view from budget', async () => {
    await openButton('统计')
    await selectOption('全部支出')
    await openButton('资金')
    await selectOption('预算')
    await setInput('input[type="month"]', '2026-10')
    await clickAction('查看 2026年10月日常支出')
    expect(container.textContent).toContain('这个月还没有日常消费')
    await clickAction('设置预算')
    expect(container.querySelector('input[type="month"]')).toHaveProperty('value', '2026-10')
    await popAfterClick('返回')
    await popAfterClick('返回')
    expect(container.querySelector('input[type="month"]')).toHaveProperty('value', '2026-10')
    await openButton('首页')
    await openButton('资金')
    expect(container.querySelector('input[type="month"]')).toHaveProperty('value', '2026-10')
  })

  it('starts an income entry in the selected historical month and returns to that month', async () => {
    await openButton('统计')
    await openButton('10月')
    await selectOption('收入')
    await clickAction('记一笔')
    expect(container.querySelector('input[type="date"]')).toHaveProperty('value', '2026-10-31')
    expect(container.querySelector('input[type="radio"]:checked')).toHaveProperty('value', 'income')
    await popAfterClick('取消')
    expect(window.location.pathname).toBe('/stats/month/2026-10')
    expect(container.textContent).toContain('收入分类')
  })

  it('links the imported data to an unfiltered ledger and savings and keeps the result on return', async () => {
    await openButton('设置')
    const backup = { transactions, savingsBuckets: [createGeneralSavingsBucket()], savingsMovements: [], openingDisposableBalance: 0 }
    const file = new File([], 'backup.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', { value: async () => serializeBackup(backup) })
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!
    await act(async () => {
      Object.defineProperty(input, 'files', { configurable: true, value: [file] })
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await clickAction('预览导入')
    await clickAction('确认合并')
    expect(importBackupData).toHaveBeenCalledWith(backup, 'merge')
    expect(reloadAllData).toHaveBeenCalledTimes(1)
    await clickAction('查看账单')
    expect(container.textContent).toContain('找到 4 笔')
    await popAfterClick('返回')
    await clickAction('查看储蓄')
    expect(container.textContent).toContain('储蓄总额')
    await popAfterClick('返回')
    expect(container.textContent).toContain('已合并账单与储蓄')
  })
})
