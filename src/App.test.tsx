// @vitest-environment jsdom
import { createHash } from 'node:crypto'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MantineProvider } from '@mantine/core'
import { ModalsProvider } from '@mantine/modals'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import type { CategoryBudget, MonthlyBudget } from './domain/budget'
import type { Transaction } from './domain/transaction'
import type { BillTemplate } from './domain/templates'
import { createGeneralSavingsBucket, type SavingsBucket } from './domain/savings'
import { serializeBackup } from './lib/backup'
import { changeTransactions, updateCategory } from './lib/db'
import { confirmBillReminder, deleteCategoryBudget, getBackupStatus, importBackupData, importNewTransactions, saveBillTemplate, saveCategoryBudget, saveSavingsBucket, saveSavingsMovement, saveTransaction } from './lib/db'

const initialTransactions: Transaction[] = [
  { id: 'meal', type: 'expense', amount: 25, category: '餐饮', note: '日常午餐', occurredAt: '2026-11-10', includeInBudget: true },
  { id: 'trip', type: 'expense', amount: 200, category: '旅行', note: '本月酒店', occurredAt: '2026-11-11', includeInBudget: false },
  { id: ' 旧账单/..%2F? ', type: 'expense', amount: 300, category: '旅行', note: '上月酒店', occurredAt: '2026-10-11', includeInBudget: false },
  { id: 'salary', type: 'income', amount: 1000, category: '工资', note: '本月薪资', occurredAt: '2026-11-12', includeInBudget: false },
]
let transactions: Transaction[]
const refreshLedger = vi.fn(async () => {})
const mutateLedger = vi.fn(async (write: () => Promise<void>, onCommitted?: () => void) => {
  await write()
  onCommitted?.()
  await refreshLedger()
})
const budgets: MonthlyBudget[] = []
const categoryBudgets: CategoryBudget[] = []
const billTemplates: BillTemplate[] = []
const savingsBuckets: SavingsBucket[] = []
const calibrateBalance = vi.fn(async (_value: number) => {})
let refreshError: string | null = null

vi.mock('./context/AppDataContext', () => ({
  AppDataProvider: ({ children }: { children: React.ReactNode }) => children,
  useAppData: () => ({ transactions, budgets, categoryBudgets, billTemplates, savingsBuckets, savingsMovements: [], openingDisposableBalance: 0, mutateLedger, refreshLedger, refreshError, calibrateBalance }),
}))
vi.mock('./components/PwaUpdatePrompt', () => ({ PwaUpdatePrompt: () => null }))
vi.mock('./lib/db', async (importOriginal) => ({
  ...await importOriginal<typeof import('./lib/db')>(),
  saveTransaction: vi.fn().mockResolvedValue(undefined),
  updateCategory: vi.fn().mockResolvedValue(undefined),
  changeTransactions: vi.fn().mockResolvedValue(undefined),
  saveBillTemplate: vi.fn(async () => {}),
  saveCategoryBudget: vi.fn(async () => {}),
  deleteCategoryBudget: vi.fn(async () => {}),
  confirmBillReminder: vi.fn(async () => {}),
  saveSavingsBucket: vi.fn(async () => {}),
  saveSavingsMovement: vi.fn(async () => {}),
  importBackupData: vi.fn().mockResolvedValue(undefined),
  importNewTransactions: vi.fn(),
  getBackupStatus: vi.fn(),
}))

let root: Root
let container: HTMLDivElement

beforeEach(async () => {
  transactions = [...initialTransactions]
  budgets.length = 0
  categoryBudgets.length = 0
  billTemplates.length = 0
  savingsBuckets.length = 0
  refreshError = null
  vi.clearAllMocks()
  vi.mocked(getBackupStatus).mockResolvedValue({ lastExportAt: null, lastJsonAt: null, changes: 0 })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 20, 12))
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0 }))
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Object.defineProperty(document, 'fonts', { configurable: true, value: new EventTarget() })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 320, 192))
  window.history.replaceState(null, '', '/')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await Promise.all([
    import('./pages/StatsPage'), import('./pages/MonthTransactionsPage'), import('./pages/TransactionSearchPage'),
    import('./pages/SettingsPage'), import('./pages/BillTemplatesPage'), import('./pages/FundsPage'),
    import('./pages/EntryPage'), import('./pages/EditTransactionPage'), import('./pages/TransactionDetailPage'),
  ])
  await act(async () => root.render(<MantineProvider env="test"><ModalsProvider><App /></ModalsProvider></MantineProvider>))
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

async function setInput(selector: string, value: string, scope: ParentNode = container) {
  const input = scope.querySelector<HTMLInputElement>(selector)!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function chooseImportFile(file: File) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [file] })
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

describe('mobile viewport and scroll boundaries', () => {
  async function resizeViewport(height: number, offsetTop = 0) {
    await act(async () => {
      const viewport = window.visualViewport!
      Object.assign(viewport, { height, offsetTop })
      viewport.dispatchEvent(new Event('resize'))
      await new Promise(requestAnimationFrame)
    })
  }

  it('keeps the frame fixed at scroll boundaries but follows a raised keyboard', async () => {
    const frame = container.querySelector('main')!
    await resizeViewport(window.innerHeight, -40)
    expect(frame.style.top).toBe('0px')
    await resizeViewport(window.innerHeight, 32)
    expect(frame.style.top).toBe('0px')

    await clickAction('搜索')
    const search = container.querySelector<HTMLInputElement>('input[type="search"]')!
    await act(async () => search.focus())
    await resizeViewport(window.innerHeight - 300, 80)
    expect(frame.style.top).toBe('80px')
    await resizeViewport(window.innerHeight - 300, 340)
    expect(frame.style.top).toBe('300px')
    await act(async () => search.blur())
    expect(frame.style.top).toBe('0px')
  })

  it('blocks only outward vertical drags on the active scroller without native overscroll support', async () => {
    function drag(target: Element, dx: number, dy: number, fingers = 1) {
      function send(type: string, clientX: number, clientY: number) {
        const touches = Array.from({ length: fingers }, () => ({ clientX, clientY }))
        const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches })
        target.dispatchEvent(event)
        return event.defaultPrevented
      }
      send('touchstart', 150, 250)
      return send('touchmove', 150 + dx, 250 + dy)
    }

    await openButton('资金')
    const list = container.querySelector<HTMLElement>('.page-layout__content')!
    const card = list.querySelector('.savings-summary')!
    const outer = container.querySelector<HTMLElement>('.book-app-enter')!
    for (const element of [list, outer]) {
      element.style.overflowY = 'auto'
      Object.defineProperties(element, { clientHeight: { value: 400 }, scrollHeight: { value: 800 } })
    }
    outer.scrollTop = 100
    expect(drag(card, 0, 50)).toBe(true)
    expect(drag(card, 0, -50)).toBe(false)
    expect(drag(card, 60, 10)).toBe(false)
    expect(drag(card, 0, 50, 2)).toBe(false)
    list.scrollTop = 400
    expect(drag(card, 0, -50)).toBe(true)
    expect(drag(card, 0, 50)).toBe(false)

    await openButton('设置')
    const settings = container.querySelector('.settings-page')!
    expect(drag(settings, 0, 50)).toBe(false)
    outer.scrollTop = 400
    expect(drag(settings, 0, -50)).toBe(true)
  })

  it('keeps all five actions on the dashboard when the visual viewport shrinks', async () => {
    await resizeViewport(window.innerHeight - 1)
    expect(container.querySelectorAll('nav button')).toHaveLength(5)
    await resizeViewport(window.innerHeight - 300)
    expect(container.querySelectorAll('nav button')).toHaveLength(5)
  })

  it('hides the bar during search input and restores it on keyboard dismissal or blur', async () => {
    await clickAction('搜索')
    const search = container.querySelector<HTMLInputElement>('input[type="search"]')!
    await act(async () => search.focus())
    await resizeViewport(window.innerHeight - 300)
    expect(container.querySelector('nav')).toBeNull()
    await resizeViewport(window.innerHeight - 34)
    expect(container.querySelectorAll('nav button')).toHaveLength(5)
    await resizeViewport(window.innerHeight - 300)
    await act(async () => search.blur())
    expect(container.querySelectorAll('nav button')).toHaveLength(5)
  })
})

describe('journal palettes', () => {
  afterEach(() => {
    delete document.documentElement.dataset.palette
    delete document.documentElement.dataset.regularPalette
    localStorage.removeItem('accounting-book-festival')
    localStorage.removeItem('accounting-book-palette')
  })

  it('keeps the selected palette across pages and display modes', async () => {
    await openButton('设置')
    const selected = () => container.querySelector<HTMLInputElement>('input[name=palette]:checked')?.value
    expect(selected()).toBe('coffee')
    for (const [label, id] of [['焦糖橘', 'caramel'], ['极简墨黑', 'graphite'], ['莫兰迪紫', 'mauve'], ['奶咖复古', 'coffee'], ['雾霾蓝', 'mist']]) {
      await selectOption(label)
      expect(selected()).toBe(id)
      expect(document.documentElement.dataset.palette).toBe(id)
      expect(localStorage.getItem('accounting-book-palette')).toBe(id)
    }
    await selectOption('暗色')
    await openButton('首页')
    expect(document.documentElement.dataset.palette).toBe('mist')
    await openButton('设置')
    await selectOption('明亮')
    expect(selected()).toBe('mist')
  })

  it('restores the regular palette after switching festivals and pages', async () => {
    await openButton('设置')
    await selectOption('雾霾蓝')
    await selectOption('春节 · 朱砂')
    expect(document.documentElement.dataset.palette).toBe('spring')
    await selectOption('中秋 · 桂月')
    expect(localStorage.getItem('accounting-book-palette')).toBe('mist')
    expect(localStorage.getItem('accounting-book-festival')).toBe('moon')
    await openButton('首页')
    await openButton('设置')
    await clickAction('恢复常用配色 · 雾霾蓝')
    expect(document.documentElement.dataset.palette).toBe('mist')
    expect(localStorage.getItem('accounting-book-festival')).toBeNull()
  })

  it('still switches palettes when browser storage is blocked', async () => {
    await openButton('设置')
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    await selectOption('极简墨黑')
    expect(document.documentElement.dataset.palette).toBe('graphite')
    expect(container.textContent).toContain('无法保存配色')
    write.mockRestore()
  })
})

describe('new entries', () => {
  it('manages categories from settings and prevents a duplicate rename', async () => {
    await openButton('设置')
    await clickAction('分类管理')
    await clickAction('上移购物')
    expect(updateCategory).toHaveBeenCalledWith('expense', { action: 'move', name: '购物', direction: -1 })
    await clickAction('隐藏娱乐')
    expect(updateCategory).toHaveBeenCalledWith('expense', { action: 'toggle', name: '娱乐' })
    await clickAction('重命名餐饮')
    await setInput('.mantine-Modal-content input', ' 购物 ', document)
    expect(action('保存分类').disabled).toBe(true)
    await setInput('.mantine-Modal-content input', '三餐', document)
    await clickAction('保存分类')
    expect(updateCategory).toHaveBeenCalledWith('expense', { action: 'rename', name: '餐饮', next: '三餐' })
    await clickAction('新增分类')
    await setInput('.mantine-Modal-content input', ' 宠物 ', document)
    await clickAction('保存分类')
    expect(updateCategory).toHaveBeenCalledWith('expense', { action: 'add', name: '宠物' })
  })

  it('keeps the default category and offers editable notes for the selected type and category', async () => {
    transactions.unshift(
      { ...initialTransactions[0], id: 'recent-expense', category: '交通' },
      { ...initialTransactions[3], id: 'recent-income', category: '奖金' },
    )
    await openButton('记账')
    expect(container.querySelector('[role="radio"][aria-checked="true"]')?.textContent).toBe('餐饮')
    expect(container.querySelector('[aria-label="最近 30 天常用分类"]')?.textContent).toContain('餐饮')
    expect(container.querySelector('textarea')!.value).toBe('')
    await clickAction('日常午餐')
    expect(container.querySelector('textarea')!.value).toBe('日常午餐')
    expect(container.textContent).not.toContain('本月酒店')
    await selectOption('收入')
    expect(container.querySelector('[role="radio"][aria-checked="true"]')?.textContent).toBe('工资')
    expect(container.querySelector('[aria-label="快捷备注"]')?.textContent).toBe('本月薪资')
  })

  it('copies a past expense with a reserved ID to today without editing the original or confirming a reminder', async () => {
    await clickAction('查看上月结余 -300.00')
    await act(async () => container.querySelector<HTMLButtonElement>('.transaction-row')!.click())
    await clickAction('再记一笔')
    expect(container.querySelector<HTMLInputElement>('input[type=date]')!.value).toBe('2026-11-20')
    await popAfterClick('取消')
    expect(saveTransaction).not.toHaveBeenCalled()
    await clickAction('再记一笔')
    await clickAction('输入加号')
    await clickAction('输入 2')
    await popAfterClick('保存')
    expect(saveTransaction).toHaveBeenCalledTimes(1)
    expect(saveTransaction).toHaveBeenCalledWith({
      id: expect.not.stringMatching(/旧账单/), type: 'expense', amount: 302, category: '旅行', note: '上月酒店',
      occurredAt: expect.stringMatching(/^2026-11-20 /), includeInBudget: false,
    })
    expect(confirmBillReminder).not.toHaveBeenCalled()
  })

  it('only requests haptics after a successful save and tolerates a blocked vibration API', async () => {
    const vibrate = vi.fn(() => { throw new Error('blocked') })
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { vibrate }))
    await openButton('记账')
    await clickAction('输入 1')
    vi.mocked(saveTransaction).mockRejectedValueOnce(new Error('write failed'))
    await clickAction('保存')
    expect(vibrate).not.toHaveBeenCalled()
    await popAfterClick('保存')
    expect(vibrate).toHaveBeenCalledTimes(1)
    expect(vibrate).toHaveBeenCalledWith(12)
  })

  it('still saves a manually entered note', async () => {
    await openButton('记账')
    await clickAction('输入 1')
    const note = container.querySelector('textarea')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(note, '手写备注')
      note.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await popAfterClick('保存')
    expect(saveTransaction).toHaveBeenCalledWith(expect.objectContaining({ note: '手写备注' }))
  })
})

describe('bill templates and reminder confirmation', () => {
  it('creates a recurring template and opens the prefilled bill for explicit confirmation', async () => {
    vi.mocked(saveBillTemplate).mockImplementationOnce(async (template) => {
      billTemplates.push({ ...template, lastHandledDate: null })
    })
    vi.mocked(confirmBillReminder).mockImplementationOnce(async (_id, date) => {
      billTemplates[0] = { ...billTemplates[0], lastHandledDate: date }
    })
    expect(container.textContent).not.toContain('账单模板')
    await openButton('记账')
    await clickAction('账单模板')
    await clickAction('新建')
    const drawer = document.querySelector('[role="dialog"]')!
    await setInput('input[placeholder="例如：房租"]', '房租', drawer)
    await setInput('input[type="number"]', '1200', drawer)
    await act(async () => {
      const frequency = [...drawer.querySelectorAll('select')].find((select) => [...select.options].some(({ value }) => value === 'monthly'))!
      frequency.value = 'monthly'
      frequency.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await clickAction('保存模板')
    expect(saveBillTemplate).toHaveBeenCalledWith(expect.objectContaining({ name: '房租', reminder: { frequency: 'monthly', startDate: '2026-11-20', paused: false } }), 'create')
    expect(saveTransaction).not.toHaveBeenCalled()

    await clickAction('确认记账')
    expect(container.textContent).toContain('房租 · 2026-11-20 这期')
    expect(container.querySelector('output')?.textContent).toBe('1200')
    expect(container.querySelector('input[type="date"]')).toHaveProperty('value', '2026-11-20')
    expect(confirmBillReminder).not.toHaveBeenCalled()
    await popAfterClick('保存')
    expect(confirmBillReminder).toHaveBeenCalledWith(billTemplates[0].id, '2026-11-20', expect.objectContaining({ amount: 1200 }))
    expect(container.textContent).toContain('下次提醒 2026-12-20')
  })

  it('keeps the unsaved entry when returning from template management', async () => {
    await openButton('记账')
    await setInput('input[type="date"]', '2026-11-18')
    await clickAction('账单模板')
    expect(container.textContent).toContain('还没有模板')
    await popAfterClick('返回')
    expect(container.querySelector('input[type="date"]')).toHaveProperty('value', '2026-11-18')
    expect(saveTransaction).not.toHaveBeenCalled()
  })

  it('uses the date from the draft when selecting a template in management', async () => {
    billTemplates.push({ id: 'meal-template', name: '午餐', type: 'expense', amount: 28, category: '餐饮', note: '', includeInBudget: true, reminder: null, lastHandledDate: null })
    await openButton('记账')
    await setInput('input[type="date"]', '2026-11-16')
    await clickAction('管理模板')
    await clickAction('使用模板')
    expect(container.querySelector('input[type="date"]')).toHaveProperty('value', '2026-11-16')
    expect(container.querySelector('output')?.textContent).toBe('28')
    expect(saveTransaction).not.toHaveBeenCalled()
  })

  it('uses a regular template while keeping the selected date and saving a regular bill', async () => {
    billTemplates.push({ id: 'salary-template', name: '工资', type: 'income', amount: 1200.5, category: '工资', note: '每月薪资', includeInBudget: false, reminder: null, lastHandledDate: null })
    await openButton('记账')
    await setInput('input[type="date"]', '2026-11-18')
    const chooser = container.querySelector<HTMLInputElement>('[aria-label="套用账单模板"]')!
    await act(async () => chooser.click())
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((item) => item.textContent === '工资 · 收入 1200.50')!
    await act(async () => option.click())
    expect(container.querySelector('output')?.textContent).toBe('1200.5')
    expect(container.querySelector('textarea')).toHaveProperty('value', '每月薪资')
    expect(container.querySelector('input[type="date"]')).toHaveProperty('value', '2026-11-18')
    await popAfterClick('保存')
    expect(saveTransaction).toHaveBeenCalledWith(expect.objectContaining({ type: 'income', amount: 1200.5, category: '工资', note: '每月薪资' }))
    expect(confirmBillReminder).not.toHaveBeenCalled()
  })

  it('shows a newly due reminder when the homepage regains focus', async () => {
    billTemplates.push({ id: 'later', name: '订阅', type: 'expense', amount: 15, category: '通讯', note: '', includeInBudget: true, reminder: { frequency: 'monthly', startDate: '2026-11-21', paused: false }, lastHandledDate: null })
    expect(container.textContent).not.toContain('待确认')
    await act(async () => {
      vi.setSystemTime(new Date(2026, 10, 21, 12))
      window.dispatchEvent(new Event('focus'))
    })
    await clickAction('周期账单 · 1 项待确认')
    expect(action('确认记账')).toBeDefined()
  })
})

describe('ledger updates', () => {
  it('offers a read-only retry if refreshing the saved ledger failed', async () => {
    refreshError = '读取失败'
    await act(async () => root.render(<MantineProvider env="test"><App /></MantineProvider>))
    expect(container.textContent).toContain('更改已保存，账本刷新失败')
    await clickAction('重试刷新')
    expect(refreshLedger).toHaveBeenCalledTimes(1)
    expect(mutateLedger).not.toHaveBeenCalled()
    expect(saveTransaction).not.toHaveBeenCalled()
  })

  it('opens and saves each savings form independently', async () => {
    const general = createGeneralSavingsBucket()
    savingsBuckets.push(general)
    await openButton('资金')

    expect(container.textContent).not.toContain('创建一个目标')
    expect(container.textContent).not.toContain('专项资金0 项')
    await clickAction('创建专项资金')
    const goalForm = document.querySelector('[role="dialog"]')!
    await setInput('input[placeholder="例如：买电脑"]', '旅行', goalForm)
    await setInput('input[type="number"]', '50.25', goalForm)
    await setInput('input[type="date"]', '2026-12-20', goalForm)
    expect(goalForm.textContent).toContain('建议每月存 25.13')
    await clickAction('创建')
    expect(saveSavingsBucket).toHaveBeenCalledWith(expect.objectContaining({ name: '旅行', targetAmount: 50.25, status: 'active' }))
    expect(document.querySelector('[role="dialog"]')).toBeNull()

    await clickAction('存入')
    const movementForm = document.querySelector('[role="dialog"]')!
    await setInput('input[type="number"]', '4.25', movementForm)
    await clickAction('保存')
    expect(saveSavingsMovement).toHaveBeenCalledWith(expect.objectContaining({ bucketId: general.id, type: 'deposit', amount: 4.25 }))

    await openButton('当前可支配')
    const balanceForm = document.querySelector('[role="dialog"]')!
    await setInput('input[type="number"]', '450.27', balanceForm)
    await clickAction('确认校准')
    expect(calibrateBalance).toHaveBeenCalledWith(450.27)
  })
})

describe('savings suggestions', () => {
  it('updates the suggested deposit in the editor only', async () => {
    savingsBuckets.push({ id: 'goal', name: '旅行', kind: 'goal', targetAmount: 100, targetDate: '2026-12-20', status: 'active', createdAt: '2026-10-01' })
    await openButton('资金')
    expect(container.textContent).not.toContain('建议每月存')
    await clickAction('编辑旅行')
    const editor = document.querySelector('[role="dialog"]')!
    expect(editor.textContent).toContain('建议每月存 50.00')
    await setInput('input[type="number"]', '120', editor)
    expect(editor.textContent).toContain('建议每月存 60.00')
    await setInput('input[type="date"]', '', editor)
    expect(editor.textContent).not.toContain('建议每月存')
  })
})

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
    expect(container.textContent).toContain('总收入1000.00日常消费25.00实际结余+475.00')
    expect(action('10月实际结余 -300.00')).toBeDefined()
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
    expect(container.textContent).toContain('日常消费0.00实际结余-300.00')
    expect(container.textContent).not.toContain('日常结余')
    expect(container.textContent).not.toContain('上月酒店')
  })

  it('lists actual surplus for all elapsed months, including months without bills', async () => {
    await openButton('统计')
    expect(action('11月全部支出 225.00')).toBeDefined()
    expect(action('11月实际结余 775.00')).toBeDefined()
    expect(action('9月实际结余 0.00')).toBeDefined()
    expect(action('1月实际结余 0.00')).toBeDefined()
    expect(container.querySelector('article[aria-label="2026年12月概览"]')).toBeNull()

    await selectOption('全部支出')
    expect(action('11月全部支出 225.00')).toBeDefined()
    expect(action('11月实际结余 775.00')).toBeDefined()
  })

  it('uses December of the previous year when opened in January', async () => {
    vi.setSystemTime(new Date(2027, 0, 10, 12))
    await act(async () => root.render(<MantineProvider env="test"><App /></MantineProvider>))
    await clickAction('查看上月结余 0.00')
    expect(window.location.pathname).toBe('/stats/month/2026-12')
    expect(container.textContent).toContain('收入0.00总支出0.00实际结余0.00')
  })
})

describe('spending insights and annual reports', () => {
  it('uses daily spending for the budget forecast in either scope and opens the same budget', async () => {
    budgets.push({ month: '2026-11', amount: 40 })
    await openButton('统计')
    await selectOption('消费洞察')
    expect(container.textContent).toContain('预计月底日常消费 37.50')
    expect(container.textContent).toContain('预计预算剩余 2.50')
    expect(action('查看最大单笔').textContent).toContain('餐饮')
    await selectOption('全部支出')
    expect(action('查看最大单笔').textContent).toContain('旅行')
    expect(container.textContent).toContain('预计预算剩余 2.50')
    await clickAction('查看最大单笔')
    expect(container.textContent).toContain('本月酒店')
    await popAfterClick('返回')
    await clickAction('查看本月预算预测')
    expect(container.textContent).toContain('预计预算剩余 2.50')
  })

  it('drills down with the comparison period, selected scope, category and weekday filter', async () => {
    await openButton('统计')
    await selectOption('消费洞察')
    await selectOption('全部支出')
    await clickAction('查看上月同期旅行流水')
    expect(container.textContent).toContain('2026-10-01 至 2026-10-20 · 支出 · 旅行')
    expect(container.textContent).toContain('上月酒店')
    await popAfterClick('返回')
    await clickAction('查看本期旅行流水')
    expect(container.textContent).toContain('2026-11-01 至 2026-11-20 · 支出 · 旅行')
    expect(container.textContent).toContain('本月酒店')
    await popAfterClick('返回')
    await selectOption('日常消费')
    const weekday = container.querySelector<HTMLButtonElement>('[aria-label="日均支出"] button')!
    await act(async () => weekday.click())
    expect(container.textContent).toContain('周一至周五 · 支出 · 支出仅含日常消费')
    expect(container.textContent).toContain('日常午餐')
    expect(container.textContent).not.toContain('本月酒店')
    await popAfterClick('返回')
    await clickAction('2026-11日常消费 25.00')
    expect(container.textContent).toContain('2026-11-01 至 2026-11-20 · 支出 · 支出仅含日常消费')
  })

  it('counts all expenses in annual reports and opens the selected historical month in insights', async () => {
    await openButton('统计')
    await selectOption('年度报告')
    expect(action('查看年度收支').textContent).toContain('475.00')
    expect(action('查看11月消费洞察').textContent).toContain('77.5%')
    expect(action('查看10月消费洞察').textContent).toContain('—')
    await clickAction('查看年度旅行支出')
    expect(container.textContent).toContain('2026-01-01 至 2026-11-20 · 支出 · 旅行')
    expect(container.textContent).toContain('找到 2 笔')
    await popAfterClick('返回')
    await clickAction('查看10月消费洞察')
    expect(action('查看2026-10全部支出').textContent).toContain('300.00')
    expect(container.textContent).not.toContain('预计月底')
  })
})

describe('monthly overview', () => {
  it('shows the overview first with budget status calculated only from daily expenses', async () => {
    budgets.push({ month: '2026-11', amount: 30 }, { month: '2026-12', amount: 200 })
    await openButton('统计')
    expect(action('年度图表').getAttribute('aria-expanded')).toBe('false')
    expect(container.textContent).not.toContain('年度走势')
    expect(action('11月收入 1000.00')).toBeDefined()
    expect(action('11月全部支出 225.00')).toBeDefined()
    expect(action('11月实际结余 775.00')).toBeDefined()
    expect(action('11月预算剩余 5.00')).toBeDefined()
    expect(action('10月预算剩余 未设置')).toBeDefined()
    expect(action('12月预算剩余 200.00')).toBeDefined()

    await clickAction('年度图表')
    expect(action('年度图表').getAttribute('aria-expanded')).toBe('true')
    expect(container.textContent).toContain('年度走势')
    await clickAction('年度图表')
    expect(container.textContent).not.toContain('年度走势')
  })

  it('opens the corresponding income, full expenses and budget from each overview amount', async () => {
    budgets.push({ month: '2026-11', amount: 20 })
    await openButton('统计')

    await clickAction('11月收入 1000.00')
    expect(container.textContent).toContain('本月薪资')
    await popAfterClick('返回')
    await clickAction('11月全部支出 225.00')
    expect(container.textContent).toContain('本月酒店')
    await popAfterClick('返回')
    await clickAction('11月实际结余 775.00')
    expect(container.textContent).toContain('总支出225.00实际结余775.00')
    await popAfterClick('返回')
    await clickAction('11月预算超出 5.00')
    expect(container.querySelector('input[type="month"]')).toHaveProperty('value', '2026-11')
    expect(container.textContent).toContain('已超出5.00')
  })

  it('links to a month with a category budget and no bills or total budget', async () => {
    categoryBudgets.push(
      { month: '2026-11', category: '餐饮', amount: 80 },
      { month: '2026-12', category: '交通', amount: 120 },
      { month: '2027-02', category: '历史分类', amount: 100 },
    )
    await openButton('统计')
    await openButton('首页')
    expect(container.querySelector('.journal-budget')!.textContent).toContain('1 项分类预算')
    await openButton('统计')
    await clickAction('12月分类预算 1 项')
    expect(container.querySelector('input[type="month"]')).toHaveProperty('value', '2026-12')
    expect(container.textContent).toContain('尚未设置总预算')
    expect(action('分类预算').textContent).toContain('1 项')
    await clickAction('分类预算')
    expect(container.querySelector('[aria-label="交通分类预算"]')?.textContent).toContain('已用0.00额度120.00剩余120.00')
    await setInput('input[type="month"]', '2027-02')
    expect(action('分类预算').getAttribute('aria-expanded')).toBe('false')
    await clickAction('分类预算')
    await clickAction('查看历史分类日常支出')
    expect(container.textContent).toContain('2027-02-01 至 2027-02-28')
    await clickAction('筛选 (4)')
    const selects = document.querySelector('[role="dialog"]')!.querySelectorAll('select')
    expect(selects).toHaveLength(2)
    expect(selects[0].value).toBe('expense')
    expect(document.querySelector('input[type=date]')).toHaveProperty('value', '2027-02-01')
    expect(selects[1].value).toBe('历史分类')
  })
})

describe('category budgets', () => {
  it('creates, edits, opens matching bills and clears a category budget', async () => {
    vi.mocked(saveCategoryBudget).mockImplementationOnce(async (budget) => { categoryBudgets.push(budget) })
    vi.mocked(saveCategoryBudget).mockImplementationOnce(async (budget) => { categoryBudgets[0] = budget })
    vi.mocked(deleteCategoryBudget).mockImplementationOnce(async () => { categoryBudgets.length = 0 })
    await openButton('资金')
    await selectOption('预算')
    expect(container.textContent).not.toContain('新增分类预算')
    await clickAction('分类预算')
    expect(action('分类预算').getAttribute('aria-expanded')).toBe('true')
    await clickAction('新增分类预算')
    await setInput('input[inputmode="decimal"]', '30', document.querySelector('[role="dialog"]')!)
    await clickAction('保存分类预算')
    expect(saveCategoryBudget).toHaveBeenLastCalledWith({ month: '2026-11', category: '餐饮', amount: 30 }, 'create')
    expect(container.querySelector('[aria-label="餐饮分类预算"]')?.textContent).toContain('已用25.00额度30.00剩余5.00')

    await clickAction('编辑餐饮预算')
    await setInput('input[inputmode="decimal"]', '20', document.querySelector('[role="dialog"]')!)
    await clickAction('保存分类预算')
    expect(saveCategoryBudget).toHaveBeenLastCalledWith({ month: '2026-11', category: '餐饮', amount: 20 }, 'edit')
    expect(container.querySelector('[aria-label="餐饮分类预算"]')?.textContent).toContain('已用25.00额度20.00已超出5.00')

    await clickAction('查看餐饮日常支出')
    expect(container.textContent).toContain('2026-11-01 至 2026-11-30 · 支出 · 支出仅含日常消费 · 餐饮')
    expect(container.textContent).toContain('找到 1 笔')
    expect(container.textContent).toContain('日常午餐')
    await popAfterClick('返回')
    expect(container.querySelector('input[type="month"]')).toHaveProperty('value', '2026-11')
    await clickAction('清除餐饮预算')
    await clickAction('清除预算')
    expect(deleteCategoryBudget).toHaveBeenCalledWith('2026-11', '餐饮')
    expect(container.querySelector('[aria-label="餐饮分类预算"]')).toBeNull()
  })
})

describe('dashboard month navigation', () => {
  it('ignores edge gestures and vertical scrolling, switches months and reveals row actions without opening detail', async () => {
    async function drag(element: Element, x: number, dx: number, dy = 0) {
      await act(async () => {
        for (const [type, progress] of [['pointerdown', 0], ['pointermove', 0.5], ['pointerup', 1]] as const) {
          const event = new MouseEvent(type, { bubbles: true, clientX: x + dx * progress, clientY: 100 + dy * progress })
          element.dispatchEvent(Object.assign(event, { isPrimary: true, pointerId: 1 }))
        }
      })
    }
    const cover = container.querySelector('.ledger-surface')!
    await drag(cover, 12, 120)
    await drag(cover, 120, 80, 140)
    await drag(cover, 140, -100)
    expect(window.location.search).toBe('')
    await drag(cover, 120, 90)
    expect(window.location.search).toBe('?month=2026-10')
    const row = container.querySelector('.transaction-row')!
    await drag(row, 200, -110)
    await act(async () => { row.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })) })
    expect(window.location.pathname).toBe('/')
    await clickAction('删除')
    await clickAction('取消')
    expect(mutateLedger).not.toHaveBeenCalled()
    await drag(row, 200, -110)
    await clickAction('编辑')
    await popAfterClick('取消')
    expect(window.location.pathname).toBe('/')
    expect(window.location.search).toBe('?month=2026-10')
  })

  it('preserves the selected calendar day when opening a bill or backfilling and disallows future days', async () => {
    await clickAction('日历')
    expect(action('2026-11-21 收入 0.00 支出 0.00').disabled).toBe(true)
    await clickAction('2026-11-11 收入 0.00 支出 200.00')
    expect(container.querySelectorAll('.transaction-row')).toHaveLength(1)
    expect(container.textContent).toContain('本月酒店')
    await act(async () => container.querySelector<HTMLButtonElement>('.transaction-row')!.click())
    await popAfterClick('返回')
    expect(action('2026-11-11 收入 0.00 支出 200.00').getAttribute('aria-pressed')).toBe('true')
    await clickAction('切换月份，2026年11月')
    await clickAction('10月')
    await clickAction('2026-10-15 收入 0.00 支出 0.00')
    await clickAction('补记')
    expect(container.querySelector('input[type=date]')).toHaveProperty('value', '2026-10-15')
    await popAfterClick('取消')
    expect(action('2026-10-15 收入 0.00 支出 0.00').getAttribute('aria-pressed')).toBe('true')
    await clickAction('流水')
    expect(container.textContent).toContain('上月酒店')
  })

  it('sums every matching row before pagination and selects across pages', async () => {
    transactions = Array.from({ length: 101 }, (_, index) => ({ ...initialTransactions[0], id: String(index), amount: 0.01 }))
    await clickAction('搜索')
    const totals = () => container.querySelector('.day-totals')!.textContent
    expect(container.querySelectorAll('.transaction-row')).toHaveLength(100)
    expect(totals()).toContain('支 1.01')
    await clickAction('多选')
    await clickAction('全选 101 笔')
    expect(container.textContent).toContain('已选 101 笔')
    await clickAction('加载更多（还有 1 笔）')
    expect(container.querySelectorAll('.transaction-row[aria-pressed=true]')).toHaveLength(101)
    expect(totals()).toContain('支 1.01')
    await clickAction('预算归属')
    await clickAction('确认修改')
    expect(changeTransactions).toHaveBeenCalledWith(transactions, { action: 'budget', includeInBudget: false })
  })

  it('limits mixed selections to confirmed deletion and resets selection on search changes', async () => {
    await clickAction('搜索')
    await clickAction('多选')
    await clickAction('全选 3 笔')
    expect(container.textContent).toContain('收入 1000.00 · 支出 225.00')
    expect(action('改分类').disabled).toBe(true)
    expect(action('预算归属').disabled).toBe(true)
    await clickAction('删除')
    await clickAction('取消')
    expect(changeTransactions).not.toHaveBeenCalled()
    await setInput('input[type=search]', '酒店')
    expect(container.textContent).not.toContain('已选')
    await clickAction('多选')
    await clickAction('全选 1 笔')
    await clickAction('删除')
    await clickAction('确认删除')
    expect(changeTransactions).toHaveBeenCalledWith([initialTransactions[1]], { action: 'delete' })
  })

  it('resets selection on scope changes in monthly detail and only edits matching expenses', async () => {
    await clickAction('查看本月总支出 225.00')
    await clickAction('多选')
    await clickAction('全选 2 笔')
    await selectOption('日常消费')
    expect(container.textContent).not.toContain('已选')
    await clickAction('多选')
    await act(async () => container.querySelector<HTMLButtonElement>('.transaction-row')!.click())
    await clickAction('改分类')
    const field = document.querySelector<HTMLSelectElement>('[role=dialog] select')!
    await act(async () => { field.value = '购物'; field.dispatchEvent(new Event('change', { bubbles: true })) })
    await clickAction('确认修改')
    expect(changeTransactions).toHaveBeenCalledWith([initialTransactions[0]], { action: 'category', category: '购物' })
  })

  it('keeps both expense metrics and links search, budget and details to the selected month', async () => {
    budgets.push({ month: '2026-10', amount: 500 })
    await clickAction('切换月份，2026年11月')
    expect(action('12月').disabled).toBe(true)
    await clickAction('10月')
    expect(container.querySelector('.journal-list-heading')!.textContent).toContain('10月流水1 笔')
    expect(container.textContent).toContain('上月酒店')
    expect(container.textContent).not.toContain('本月酒店')
    expect(container.querySelector('.cover-metrics')!.children).toHaveLength(4)
    expect(action('查看10月日常消费 0.00')).toBeDefined()
    expect(container.querySelector('.journal-budget')!.textContent).toContain('剩余 500.00')
    await clickAction('查看10月总支出 300.00')
    expect(window.location.pathname).toBe('/stats/month/2026-10')
    await popAfterClick('返回')
    await clickAction('搜索')
    expect(container.textContent).toContain('2026-10-01 至 2026-10-31')
    expect(container.textContent).toContain('找到 1 笔')
    await popAfterClick('返回')
    await act(async () => container.querySelector<HTMLButtonElement>('.journal-budget')!.click())
    expect(container.querySelector('input[type="month"]')).toHaveProperty('value', '2026-10')
  })

  it('supports earlier years, historical entries and returning to the current month', async () => {
    await clickAction('切换月份，2026年11月')
    await clickAction('上一年')
    await clickAction('2月')
    expect(container.textContent).toContain('2月暂无流水')
    expect(action('查看2月总支出 0.00')).toBeDefined()
    expect(action('查看2月日常消费 0.00')).toBeDefined()
    await clickAction('记一笔')
    expect(container.querySelector('input[type="date"]')).toHaveProperty('value', '2025-02-28')
    await popAfterClick('取消')
    await clickAction('切换月份，2025年2月')
    await clickAction('回到本月')
    expect(container.textContent).toContain('本月酒店')
    expect(window.location.search).toBe('')
  })
})

describe('linked ledger workflows', () => {
  it('skips the detail after saving an edit from the dashboard but keeps it on cancel', async () => {
    await act(async () => container.querySelector<HTMLButtonElement>('.transaction-row')!.click())
    await clickAction('编辑')
    await popAfterClick('取消')
    expect(container.textContent).toContain('账单详情')
    expect(saveTransaction).not.toHaveBeenCalled()

    await clickAction('编辑')
    await setInput('input[type="date"]', '2026-11-09')
    await popAfterClick('保存')
    expect(saveTransaction).toHaveBeenCalledWith(expect.objectContaining({ occurredAt: expect.stringMatching(/^2026-11-09/) }))
    expect(window.location.pathname).toBe('/')
    expect(container.querySelector('.ledger-surface')).not.toBeNull()
    expect(container.textContent).not.toContain('账单详情')
  })

  it('still returns to detail when editing from a search launched on the dashboard', async () => {
    await clickAction('搜索')
    await setInput('input[type="search"]', '午餐')
    await act(async () => container.querySelector<HTMLButtonElement>('.transaction-row')!.click())
    await clickAction('编辑')
    await popAfterClick('保存')
    expect(container.textContent).toContain('账单详情')
    await popAfterClick('返回')
    expect(container.querySelector('input[type="search"]')).toHaveProperty('value', '午餐')
  })

  it('opens and edits an imported ID containing characters reserved in URLs without changing its identity', async () => {
    await clickAction('查看上月结余 -300.00')
    await act(async () => container.querySelector<HTMLButtonElement>('.transaction-row')!.click())
    expect(container.textContent).toContain('上月酒店')
    await clickAction('编辑')
    await popAfterClick('保存')
    expect(saveTransaction).toHaveBeenCalledWith(expect.objectContaining({ id: ' 旧账单/..%2F? ' }))
    expect(container.textContent).toContain('账单详情')
  })

  it('starts home search this month and can search all dates without losing the query', async () => {
    expect(container.textContent).not.toContain('筛选')
    await clickAction('搜索')
    expect(container.textContent).toContain('2026-11-01 至 2026-11-30')
    expect(container.textContent).toContain('找到 3 笔')
    await setInput('input[type="search"]', '酒店')
    expect(container.textContent).toContain('找到 1 笔')
    await clickAction('清除筛选')
    expect(container.textContent).toContain('找到 2 笔')
    expect(container.querySelector('input[type="search"]')).toHaveProperty('value', '酒店')
    await popAfterClick('返回')
    expect(window.location.pathname).toBe('/')
  })

  it('opens each dashboard spending total with its own scope and searches the selected month', async () => {
    await clickAction('查看本月总支出 225.00')
    expect(container.textContent).toContain('本月酒店')
    await popAfterClick('返回')
    await clickAction('查看本月日常消费 25.00')
    expect(container.textContent).not.toContain('本月酒店')
    await clickAction('搜索')
    await setInput('input[type="search"]', '午餐')
    expect(container.textContent).toContain('支出仅含日常消费')
    expect(container.querySelector('input[type="search"]')).toHaveProperty('value', '午餐')
    expect(container.textContent).toContain('2026-11-01 至 2026-11-30')
    expect(container.textContent).toContain('找到 1 笔')
    await popAfterClick('返回')
    expect(window.location.pathname).toBe('/stats/month/2026-11')
    expect(container.textContent).not.toContain('本月酒店')
  })

  it('opens chart categories as searches and returns through the edited detail with filters intact', async () => {
    await openButton('统计')
    await clickAction('年度图表')
    await clickAction('查看餐饮账单')
    expect(container.textContent).toContain('2026年 · 支出 · 支出仅含日常消费 · 餐饮')
    await setInput('input[type="search"]', '午餐')
    await act(async () => container.querySelector<HTMLButtonElement>('.transaction-row')!.click())
    expect(container.querySelector('[aria-current="page"]')?.textContent).toBe('统计')
    await clickAction('编辑')
    await popAfterClick('保存')
    expect(saveTransaction).toHaveBeenCalledWith(expect.objectContaining({ id: 'meal', note: '日常午餐' }))
    expect(refreshLedger).toHaveBeenCalledTimes(1)
    expect(container.textContent).toContain('账单详情')
    await popAfterClick('返回')
    expect(container.querySelector('input[type="search"]')).toHaveProperty('value', '午餐')
    expect(container.textContent).toContain('找到 1 笔')
    await popAfterClick('返回')
    expect(container.textContent).toContain('统计分析')
    expect(action('年度图表').getAttribute('aria-expanded')).toBe('true')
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

  it('shows a dismissible first backup prompt and checks the weekly interval only after changes', async () => {
    await clickAction('关闭备份提醒')
    expect(container.querySelector('.backup-notice')).toBeNull()
    await openButton('设置')
    vi.mocked(getBackupStatus).mockResolvedValue({ lastJsonAt: '2026-11-14', lastExportAt: '2026-11-14', changes: 1 })
    vi.setSystemTime(new Date(2026, 10, 21, 12))
    await openButton('首页')
    expect(container.querySelector('.journal-list-heading .backup-notice')!.textContent).toContain('建议备份')
    await clickAction('建议备份账本 · 去导出 JSON')
    expect(window.location.pathname).toBe('/settings')
    vi.mocked(getBackupStatus).mockResolvedValue({ lastJsonAt: '2026-11-14', lastExportAt: '2026-11-14', changes: 0 })
    await openButton('首页')
    expect(container.querySelector('.backup-notice')).toBeNull()
  })

  it('shows build details and offline release notes in settings', async () => {
    await openButton('设置')
    const about = container.querySelector('[aria-labelledby="about-heading"]')!
    expect(about.textContent).toContain('v' + __APP_INFO__.version)
    expect(about.textContent).toContain(__APP_INFO__.build)
    expect(about.textContent).toContain('更新时间')
    expect(about.contains(action('检查更新'))).toBe(true)
    await clickAction('更新日志')
    const log = document.querySelector('[role="dialog"]')!
    expect(log.textContent).toContain(__CHANGELOG__ ? 'v' + __APP_INFO__.version : '暂无正式发布记录')
  })

  it('keeps settings in the bottom bar and separates destructive actions from backups', async () => {
    expect(container.querySelectorAll('nav button')).toHaveLength(5)
    await openButton('设置')
    const danger = container.querySelector('section[aria-labelledby="danger-heading"]')!
    expect(danger.contains(action('清空全部数据'))).toBe(true)
    expect(danger.contains(action('导出 JSON'))).toBe(false)
    await clickAction('清空全部数据')
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('此操作不可恢复')
    await clickAction('取消')
    expect(mutateLedger).not.toHaveBeenCalled()
  })

  it('keeps the legacy restore warning and does not write data on preview', async () => {
    await openButton('设置')
    const file = new File([], 'legacy.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', { value: async () => JSON.stringify({
      version: 2, exportedAt: '2026-11-01', transactions, savingsBuckets: [], savingsMovements: [], openingDisposableBalance: 20,
    }) })
    await chooseImportFile(file)
    await clickAction('预览导入')
    const dialog = document.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain('恢复账单与储蓄')
    expect(dialog.textContent).not.toContain('恢复完整账本')
    await act(async () => [...dialog.querySelectorAll('label')].find((label) => label.textContent === '恢复账单与储蓄')!.click())
    expect(dialog.textContent).toContain('保留现有预算、模板和周期提醒')
    expect(importBackupData).not.toHaveBeenCalled()
  })

  it('links the imported data to an unfiltered ledger and savings and keeps the result on return', async () => {
    await openButton('设置')
    const backup = { transactions, budgets, categoryBudgets, billTemplates, savingsBuckets: [createGeneralSavingsBucket()], savingsMovements: [], openingDisposableBalance: 0 }
    const file = new File([], 'backup.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', { value: async () => serializeBackup(backup) })
    await chooseImportFile(file)
    await clickAction('预览导入')
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('恢复完整账本')
    await clickAction('确认合并')
    expect(importBackupData).toHaveBeenCalledWith(backup, 'merge')
    expect(refreshLedger).toHaveBeenCalledTimes(1)
    await clickAction('查看账单')
    expect(container.textContent).toContain('找到 4 笔')
    await popAfterClick('返回')
    await clickAction('查看储蓄')
    expect(container.textContent).toContain('储蓄总额')
    await popAfterClick('返回')
    expect(container.textContent).toContain('已合并账单与储蓄')
  })
})

describe('CSV bill import', () => {
  function csvFile(contents: string) {
    const file = new File([], '账单.CSV', { type: 'text/csv' })
    Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode(contents).buffer })
    return file
  }

  it('validates and previews the batch before writing and skips it on reimport', async () => {
    vi.stubGlobal('crypto', {
      subtle: { digest: async (_algorithm: string, bytes: Uint8Array) => createHash('sha256').update(bytes).digest() },
    })
    vi.mocked(importNewTransactions).mockImplementationOnce(async (rows) => {
      transactions = [...transactions, ...rows]
      return { added: rows.length, skipped: 0 }
    })
    await openButton('设置')
    const header = '日期,类型,金额,分类,备注,计入日常支出\n'
    await chooseImportFile(csvFile(`${header}2026-11-31,支出,15,餐饮,午饭,是`))
    await clickAction('预览导入')
    expect(container.textContent).toContain('CSV 第 2 行：日期无效')
    expect(importNewTransactions).not.toHaveBeenCalled()

    const file = csvFile(`${header}2026-11-17,支出,15,交通,长途车票,否\n2026-11-18,收入,250,兼职,活动工资,`)
    await chooseImportFile(file)
    await clickAction('预览导入')
    const dialog = document.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain('待新增 2 笔')
    expect(dialog.textContent).toContain('收入合计250.00支出合计15.00')
    expect(dialog.textContent).toContain('非日常支出')
    expect(importNewTransactions).not.toHaveBeenCalled()
    await clickAction('确认导入 CSV')
    expect(importNewTransactions).toHaveBeenCalledWith([
      expect.objectContaining({ category: '交通', amount: 15, includeInBudget: false }),
      expect.objectContaining({ category: '兼职', amount: 250, type: 'income' }),
    ])
    expect(container.textContent).toContain('CSV 导入完成，新增 2 笔')
    await clickAction('查看账单')
    expect(container.textContent).toContain('长途车票')
    expect(container.textContent).toContain('活动工资')
    await popAfterClick('返回')
    await chooseImportFile(file)
    await clickAction('预览导入')
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('待新增 0 笔 · 已导入 2 笔')
    expect(action('确认导入 CSV').disabled).toBe(true)
    expect(importNewTransactions).toHaveBeenCalledTimes(1)
    expect(importBackupData).not.toHaveBeenCalled()
  })
})
