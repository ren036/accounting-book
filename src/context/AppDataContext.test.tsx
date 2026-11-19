// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppDataProvider, useAppData } from './AppDataContext'
import { listTransactions, listBudgets, setPreference } from '../lib/db'

vi.mock('../lib/db', () => ({
  ensureGeneralSavingsBucket: vi.fn().mockResolvedValue(undefined),
  listTransactions: vi.fn().mockResolvedValue([]), listBudgets: vi.fn().mockResolvedValue([]),
  listSavingsBuckets: vi.fn().mockResolvedValue([]), listSavingsMovements: vi.fn().mockResolvedValue([]),
  getPreference: vi.fn().mockResolvedValue(null), setPreference: vi.fn().mockResolvedValue(undefined), deleteTransaction: vi.fn(),
}))

let value: ReturnType<typeof useAppData>
let root: Root
let container: HTMLDivElement
function Capture() { value = useAppData(); return <span>{value.startupError ?? value.transactions.length}</span> }
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  vi.mocked(listTransactions).mockResolvedValue([])
  vi.mocked(listBudgets).mockResolvedValue([])
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove() })

describe('startup failure recovery', () => {
  it('surfaces a read failure and can retry successfully', async () => {
    vi.mocked(listTransactions).mockRejectedValueOnce(new Error('无法打开数据库'))
    await act(async () => { root.render(<AppDataProvider><Capture /></AppDataProvider>) })
    expect(value.initialLoading).toBe(false)
    expect(value.startupError).toBe('无法打开数据库')
    await act(async () => { await value.retryStartup() })
    expect(value.startupError).toBeNull()
    expect(value.initialLoading).toBe(false)
  })

  it('keeps the previous data when one reload fails instead of publishing a partial snapshot', async () => {
    await act(async () => { root.render(<AppDataProvider><Capture /></AppDataProvider>) })
    vi.mocked(listTransactions).mockResolvedValue([{ id: 'new', type: 'expense', amount: 1, category: '餐饮', note: '', occurredAt: '2026-11-19', includeInBudget: true }])
    vi.mocked(listBudgets).mockRejectedValueOnce(new Error('预算读取失败'))
    await act(async () => { await expect(value.reloadAllData()).rejects.toThrow('预算读取失败') })
    expect(value.transactions).toEqual([])
  })

  it('toggles the hidden amount preference in both directions', async () => {
    await act(async () => { root.render(<AppDataProvider><Capture /></AppDataProvider>) })
    await act(async () => { await value.toggleSavingsAmountsHidden() })
    expect(value.savingsAmountsHidden).toBe(true)
    expect(setPreference).toHaveBeenLastCalledWith('savings-amounts-hidden', 'true')
    await act(async () => { await value.toggleSavingsAmountsHidden() })
    expect(value.savingsAmountsHidden).toBe(false)
    expect(setPreference).toHaveBeenLastCalledWith('savings-amounts-hidden', 'false')
  })
})
