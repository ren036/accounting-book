import 'fake-indexeddb/auto'
import { changeTransactions, deleteTransaction, updateCategory } from './db'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calibrateDisposableBalance, clearAllData, confirmBillReminder, db, deleteCategoryBudget, ensureGeneralSavingsBucket, getBackupStatus, getPreference, importBackupData, importNewTransactions, inheritPreviousBudget, listTransactions, loadBackupSnapshot, loadLedgerSnapshot, recordBackupExport, saveBillTemplate, saveBudget, saveCategoryBudget, saveSavingsBucket, saveSavingsMovement, deleteSavingsMovement, saveTransaction, setBillReminderPaused, setPreference, skipBillReminder } from './db'
import { createGeneralSavingsBucket, getBucketBalance, summarizeDisposable, type SavingsBucket } from '../domain/savings'
import { parseBackup, serializeBackup, type BackupData } from './backup'
import { nextReminderDate, type BillTemplateDraft } from '../domain/templates'

const transaction = { id: 't', type: 'expense' as const, amount: 20, category: '餐饮', note: '', occurredAt: '2026-11-19', includeInBudget: true }
const backup = (): BackupData => ({ transactions: [transaction], savingsBuckets: [createGeneralSavingsBucket()], savingsMovements: [], openingDisposableBalance: 200 })

beforeEach(async () => { await db.delete(); await db.open() })
afterEach(async () => { vi.restoreAllMocks(); await db.delete() })

describe('ledger snapshot', () => {
  it('loads the active ledger, budgets and preferences together', async () => {
    await ensureGeneralSavingsBucket()
    await saveTransaction(transaction)
    const budget = { month: '2026-11', amount: 30 }
    await saveBudget(budget)
    await setPreference('opening-disposable-balance', '120.50')
    await setPreference('savings-amounts-hidden', 'true')
    await setPreference('balance-card-background', 'cover')
    const snapshot = await loadLedgerSnapshot()
    expect(snapshot).toMatchObject({
      transactions: [transaction], budgets: [budget], openingDisposableBalance: 120.5,
      savingsAmountsHidden: true, savingsMovements: [],
    })
    expect(await getPreference('balance-card-background')).toBe('cover')
    expect(snapshot.savingsBuckets.map(({ kind }) => kind)).toEqual(['general'])
  })
})

describe('adding imported bills', () => {
  const rows = [{ ...transaction, id: 'csv-1' }, { ...transaction, id: 'csv-2', amount: 12 }]

  it('skips existing IDs atomically across concurrent imports and keeps local edits', async () => {
    await saveTransaction({ ...transaction, id: 'local' })
    await saveTransaction({ ...rows[0], amount: 30 })
    const revision = (await loadBackupSnapshot()).revision
    const results = await Promise.all([importNewTransactions(rows), importNewTransactions(rows)])

    expect(results).toEqual([{ added: 1, skipped: 1 }, { added: 0, skipped: 2 }])
    expect(await db.transactions.orderBy('id').toArray()).toEqual([{ ...rows[0], amount: 30 }, rows[1], { ...transaction, id: 'local' }])
    expect((await loadBackupSnapshot()).revision).toBe(revision + 1)
  })

  it('rolls back all writes if a batch fails and can retry', async () => {
    const before = await loadBackupSnapshot()
    const bulkAdd = db.transactions.bulkAdd.bind(db.transactions)
    vi.spyOn(db.transactions, 'bulkAdd').mockImplementationOnce(() => bulkAdd([rows[0]]).then(() => {
      throw new Error('模拟写入失败')
    }))
    await expect(importNewTransactions(rows)).rejects.toThrow('模拟写入失败')
    expect(await loadBackupSnapshot()).toEqual(before)
    await expect(importNewTransactions(rows)).resolves.toEqual({ added: 2, skipped: 0 })
  })
})

describe('bill templates', () => {
  const template: BillTemplateDraft = {
    id: 'rent', name: '房租', type: 'expense', amount: 1200, category: '住房', note: '房租', includeInBudget: false,
    reminder: { frequency: 'monthly', startDate: '2026-10-31', paused: false },
  }
  const due = '2026-10-31'

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 30, 12))
  })
  afterEach(() => { vi.useRealTimers() })

  it('persists templates separately from bills and clears them with the ledger', async () => {
    await saveBillTemplate(template, 'create')
    expect((await loadLedgerSnapshot()).billTemplates).toEqual([{ ...template, lastHandledDate: null }])
    expect(await listTransactions()).toEqual([])
    await clearAllData()
    expect((await loadLedgerSnapshot()).billTemplates).toEqual([])
  })

  it('confirms a period once even when two requests try to save it concurrently', async () => {
    await saveBillTemplate(template, 'create')
    await recordBackupExport((await loadBackupSnapshot()).revision)
    const results = await Promise.allSettled([
      confirmBillReminder(template.id, due, { ...transaction, id: 'first', occurredAt: due }),
      confirmBillReminder(template.id, due, { ...transaction, id: 'second', occurredAt: due }),
    ])
    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(await db.transactions.count()).toBe(1)
    const saved = await db.billTemplates.get(template.id)
    expect(saved?.lastHandledDate).toBe(due)
    expect(nextReminderDate(saved!)).toBe('2026-11-30')
    expect((await getBackupStatus()).changes).toBe(1)
  })

  it('rolls back an inserted bill if updating the period fails', async () => {
    await saveBillTemplate(template, 'create')
    await recordBackupExport((await loadBackupSnapshot()).revision)
    vi.spyOn(db.billTemplates, 'put').mockRejectedValueOnce(new Error('模拟写入失败'))
    await expect(confirmBillReminder(template.id, due, transaction)).rejects.toThrow('模拟写入失败')
    expect(await db.transactions.count()).toBe(0)
    expect((await db.billTemplates.get(template.id))?.lastHandledDate).toBeNull()
    expect((await getBackupStatus()).changes).toBe(0)
  })

  it('keeps skipped periods handled across schedule edits and rejects confirmation while paused', async () => {
    await saveBillTemplate(template, 'create')
    await setBillReminderPaused(template.id, true)
    await saveBillTemplate({ ...template, amount: 1300 }, 'edit')
    await expect(confirmBillReminder(template.id, due, transaction)).rejects.toThrow('这期提醒已处理、暂停或变更')
    await setBillReminderPaused(template.id, false)
    await skipBillReminder(template.id, due)
    await saveBillTemplate({ ...template, reminder: null }, 'edit')
    await saveBillTemplate(template, 'edit')
    await expect(confirmBillReminder(template.id, due, transaction)).rejects.toThrow('这期提醒已处理、暂停或变更')
    expect(await listTransactions()).toEqual([])
    expect(nextReminderDate((await db.billTemplates.get(template.id))!)).toBe('2026-11-30')
  })
})

describe('atomic backup operations', () => {
  const budget = { month: '2026-11', amount: 80 }
  const category = { ...budget, category: '餐饮' }
  const template = {
    id: 'monthly', name: '月费', amount: 10, category: '服务', type: 'expense' as const, note: '', includeInBudget: true,
    reminder: { frequency: 'monthly' as const, startDate: '2026-01-31', paused: true }, lastHandledDate: '2026-02-28',
  }
  const full = { ...backup(), budgets: [budget], categoryBudgets: [category], billTemplates: [template] }

  it('opens an existing v12 ledger and prepares a complete export without modifying any stored record', async () => {
    await db.transactions.bulkPut(full.transactions)
    await db.savingsBuckets.bulkPut(full.savingsBuckets)
    await db.savingsMovements.add({ id: 'deposit', bucketId: 'general-savings', type: 'deposit', amount: 10, occurredAt: '2026-01-01', note: '' })
    await db.budgets.bulkPut(full.budgets)
    await db.categoryBudgets.bulkPut(full.categoryBudgets)
    await db.billTemplates.bulkPut(full.billTemplates)
    await db.preferences.bulkPut([
      { key: 'balance-card-background', value: 'my-original-image' },
      { key: 'opening-disposable-balance', value: '200' },
      { key: 'savings-amounts-hidden', value: 'true' },
      { key: 'last-export-at', value: '2026-01-15 12:00:00' },
      { key: 'last-export-revision', value: '18' },
      { key: 'data-revision', value: '18' },
    ])
    const allTables = () => Promise.all(db.tables.map((table) => table.toArray()))
    const before = await allTables()
    db.close()
    await db.open()
    expect(db.verno).toBe(12)
    await ensureGeneralSavingsBucket()
    const ledger = await loadLedgerSnapshot()
    expect(ledger.savingsAmountsHidden).toBe(true)
    expect(await getBackupStatus()).toMatchObject({ lastExportAt: '2026-01-15 12:00:00', lastJsonAt: null })
    const json = serializeBackup((await loadBackupSnapshot()).data)
    expect(parseBackup(json)).toEqual({ ...full, savingsMovements: ledger.savingsMovements })
    expect(json).not.toContain('my-original-image')
    expect(await allTables()).toEqual(before)
  })

  it('restores a complete snapshot with reminder progress and keeps the old cover and privacy setting', async () => {
    await setPreference('balance-card-background', 'old-cover')
    await setPreference('savings-amounts-hidden', 'true')
    await importBackupData(full, 'restore')
    const exported = serializeBackup((await loadBackupSnapshot()).data)
    await saveBudget({ month: '2026-12', amount: 123 })
    await setBillReminderPaused(template.id, false)
    await importBackupData(parseBackup(exported), 'restore')
    expect((await loadBackupSnapshot()).data).toEqual(full)
    expect(await getPreference('balance-card-background')).toBe('old-cover')
    expect(await getPreference('savings-amounts-hidden')).toBe('true')
    await importBackupData(backup(), 'restore')
    expect((await loadBackupSnapshot()).data).toMatchObject({ budgets: [budget], categoryBudgets: [category], billTemplates: [template] })
  })

  it('adds missing budgets and templates on merge and keeps local conflicts on reimport', async () => {
    await importBackupData(full, 'merge')
    await saveBudget({ ...budget, amount: 111 })
    await saveCategoryBudget({ ...category, amount: 22 }, 'edit')
    await setBillReminderPaused(template.id, false)
    const edited = await loadBackupSnapshot()
    await importBackupData(full, 'merge')
    expect((await loadBackupSnapshot()).data).toEqual(edited.data)
    expect(edited.data.billTemplates[0].reminder?.paused).toBe(false)
    expect(edited.data.openingDisposableBalance).toBe(0)
  })

  it('rolls back all tables and the revision when a full restore fails', async () => {
    await importBackupData(full, 'restore')
    const before = await loadBackupSnapshot()
    vi.spyOn(db.savingsMovements, 'bulkPut').mockRejectedValueOnce(new Error('disk full'))
    await expect(importBackupData({ ...full, budgets: [], categoryBudgets: [], billTemplates: [], transactions: [] }, 'restore')).rejects.toThrow('disk full')
    expect(await loadBackupSnapshot()).toEqual(before)
  })

  it('only counts full JSON exports towards backup reminders', async () => {
    await importBackupData(full, 'restore')
    await recordBackupExport((await loadBackupSnapshot()).revision, 'xlsx')
    expect(await getBackupStatus()).toMatchObject({ changes: 1, lastJsonAt: null })
    await recordBackupExport((await loadBackupSnapshot()).revision, 'json')
    await setBillReminderPaused(template.id, false)
    await deleteCategoryBudget(category.month, category.category)
    await recordBackupExport((await loadBackupSnapshot()).revision, 'xlsx')
    expect((await getBackupStatus()).changes).toBe(2)
  })

  it('restores the backup while retaining local budgets and appearance', async () => {
    await saveBudget({ month: '2026-11', amount: 1000 })
    await setPreference('balance-card-background', 'local-cover')
    await saveTransaction({ ...transaction, id: 'local' })
    await importBackupData(backup(), 'restore')
    expect(await listTransactions()).toEqual([transaction])
    expect(await getPreference('opening-disposable-balance')).toBe('200')
    expect(await db.budgets.get('2026-11')).toEqual({ month: '2026-11', amount: 1000 })
    expect(await getPreference('balance-card-background')).toBe('local-cover')
  })

  it('merges idempotently and preserves the local opening balance', async () => {
    await setPreference('opening-disposable-balance', '500')
    await saveTransaction({ ...transaction, id: 'local' })
    await importBackupData(backup(), 'merge')
    await importBackupData(backup(), 'merge')
    expect(await db.transactions.count()).toBe(2)
    expect(await getPreference('opening-disposable-balance')).toBe('500')
  })

  it('rolls back cleared tables, new records, opening balance and revision on a mid-import write failure', async () => {
    await saveTransaction({ ...transaction, id: 'local' })
    await setPreference('opening-disposable-balance', '500')
    const before = await loadBackupSnapshot()
    vi.spyOn(db.savingsMovements, 'bulkPut').mockRejectedValueOnce(new Error('simulated disk full'))
    await expect(importBackupData(backup(), 'restore')).rejects.toThrow('disk full')
    expect(await loadBackupSnapshot()).toEqual(before)
  })

  it('rolls back a merge that would invalidate existing savings history', async () => {
    const bucket = await ensureGeneralSavingsBucket()
    await saveSavingsMovement({ id: 'd', bucketId: bucket.id, type: 'deposit', amount: 1000, occurredAt: '2026-01-01', note: '' })
    await saveSavingsMovement({ id: 'w', bucketId: bucket.id, type: 'withdrawal', amount: 800, occurredAt: '2026-02-01', note: '' })
    const data = backup()
    data.savingsMovements = [{ id: 'd', bucketId: bucket.id, type: 'deposit', amount: 100, occurredAt: '2026-01-01', note: '' }]
    const before = await loadBackupSnapshot()
    await expect(importBackupData(data, 'merge')).rejects.toThrow('余额不足')
    expect(await loadBackupSnapshot()).toEqual(before)
  })

  it('tracks changes after a snapshot without marking newer edits as exported', async () => {
    await saveTransaction(transaction)
    const snapshot = await loadBackupSnapshot()
    await saveTransaction({ ...transaction, id: 'new' })
    await recordBackupExport(snapshot.revision)
    expect((await getBackupStatus()).changes).toBe(1)
    await saveBudget({ month: '2026-11', amount: 10 })
    expect((await getBackupStatus()).changes).toBe(2)
  })

  it('keeps appearance settings and accounts for a backup that finishes after a ledger reset', async () => {
    await saveTransaction(transaction)
    await setPreference('opening-disposable-balance', '500')
    await setPreference('balance-card-background', 'cover')
    await setPreference('savings-amounts-hidden', 'true')
    const beforeReset = await loadBackupSnapshot()
    await clearAllData()
    expect(await listTransactions()).toEqual([])
    expect(await getPreference('opening-disposable-balance')).toBeNull()
    expect(await getPreference('balance-card-background')).toBe('cover')
    expect(await getPreference('savings-amounts-hidden')).toBe('true')
    expect((await loadLedgerSnapshot()).savingsBuckets.map(({ kind }) => kind)).toEqual(['general'])
    await recordBackupExport(beforeReset.revision)
    expect((await getBackupStatus()).changes).toBe(1)
  })
})

describe('savings writes', () => {
  it('uses all committed bills and savings transfers when calibrating the displayed balance', async () => {
    const bucket = await ensureGeneralSavingsBucket()
    await saveTransaction({ ...transaction, includeInBudget: false })
    await saveSavingsMovement({ id: 'd', bucketId: bucket.id, type: 'deposit', amount: 7.5, occurredAt: '2026-10-01', note: '' })
    await calibrateDisposableBalance(100)
    const { data } = await loadBackupSnapshot()
    expect(data.openingDisposableBalance).toBe(127.5)
    expect(summarizeDisposable(data.transactions, data.savingsMovements, data.openingDisposableBalance).balance).toBe(100)
  })

  it('allows deposits down to the exact remaining cent and rolls back changes that bypass the goal cap', async () => {
    const goal: SavingsBucket = { id: 'g', kind: 'goal', name: '电脑', targetAmount: 0.30, targetDate: null, createdAt: '2026-01-01', status: 'active' }
    const deposit = { id: 'd', bucketId: goal.id, type: 'deposit' as const, amount: 0.1, occurredAt: '2026-02-01', note: '' }
    const withdrawal = { ...deposit, id: 'w', type: 'withdrawal' as const, amount: 0.1, occurredAt: '2026-02-02' }
    await saveSavingsBucket(goal)
    await saveSavingsMovement(deposit)
    await saveSavingsMovement({ ...deposit, id: 'd2', amount: 0.2 })
    await saveSavingsMovement(withdrawal)
    await saveSavingsMovement({ ...deposit, id: 'd3', occurredAt: '2026-02-03' })
    await expect(saveSavingsMovement({ ...withdrawal, amount: 0.05 })).rejects.toThrow('超过专项目标金额')
    await expect(deleteSavingsMovement(withdrawal.id)).rejects.toThrow('超过专项目标金额')
    expect(getBucketBalance(await db.savingsMovements.toArray(), goal.id)).toBe(0.30)
    expect((await db.savingsMovements.get(withdrawal.id))?.amount).toBe(0.1)
  })

  it('refunds a goal containing future-dated imported movements without breaking its ledger chronology', async () => {
    const dated = '2099-02-01'
    const goal: SavingsBucket = { id: 'future', kind: 'goal', name: '旅行', targetAmount: 1000, targetDate: null, createdAt: '2026-01-01', status: 'active' }
    await importBackupData({ ...backup(), savingsBuckets: [goal], savingsMovements: [{ id: 'd', bucketId: goal.id, type: 'deposit', amount: 100, occurredAt: dated, note: '' }] }, 'merge')
    await saveSavingsBucket({ ...goal, status: 'cancelled' })
    const movements = await db.savingsMovements.toArray()
    expect(movements.find((item) => item.type === 'withdrawal')).toMatchObject({ occurredAt: dated, amount: 100 })
    expect(getBucketBalance(movements, goal.id)).toBe(0)
  })

  it('prevents deleting or reducing a deposit already used by withdrawals', async () => {
    const bucket = await ensureGeneralSavingsBucket()
    const deposit = { id: 'd', bucketId: bucket.id, type: 'deposit' as const, amount: 1000, occurredAt: '2026-01-01', note: '' }
    await saveSavingsMovement(deposit)
    await saveSavingsMovement({ ...deposit, id: 'w', type: 'withdrawal', amount: 800, occurredAt: '2026-02-01' })
    await expect(deleteSavingsMovement('d')).rejects.toThrow('余额不足')
    await expect(saveSavingsMovement({ ...deposit, amount: 500 })).rejects.toThrow('余额不足')
    expect((await db.savingsMovements.get('d'))?.amount).toBe(1000)
  })

  it('refunds cancellation once and forbids editing closed movements', async () => {
    const goal: SavingsBucket = { id: 'g', kind: 'goal', name: '电脑', targetAmount: 1000, targetDate: null, createdAt: '2026-01-01', status: 'active' }
    await saveSavingsBucket(goal)
    await saveSavingsMovement({ id: 'd', bucketId: 'g', type: 'deposit', amount: 500, occurredAt: '2026-01-01', note: '' })
    await saveSavingsBucket({ ...goal, status: 'cancelled' })
    await saveSavingsBucket({ ...goal, status: 'cancelled', name: '新名称' })
    expect(await db.savingsMovements.count()).toBe(2)
    expect(getBucketBalance(await db.savingsMovements.toArray(), 'g')).toBe(0)
    await expect(deleteSavingsMovement('d')).rejects.toThrow('已结束')
  })
})

describe('database migrations', () => {
  it('upgrades version 1, preserves live transactions and removes old deleted records', async () => {
    await db.delete()
    const legacy = new Dexie('accounting-book')
    legacy.version(1).stores({ transactions: 'id, type, category, occurredAt, updatedAt, syncStatus, deletedAt' })
    await legacy.table('transactions').bulkPut([
      { ...transaction, occurredAt: '2026-01-02T03:04:05Z', deletedAt: null, syncStatus: 'local' },
      { ...transaction, id: 'deleted', deletedAt: '2026-01-01' },
    ])
    legacy.close()
    await db.open()
    expect(await listTransactions()).toEqual([{ ...transaction, occurredAt: '2026-01-02' }])
    expect(db.verno).toBe(12)
  })
})

describe('inheriting monthly budgets', () => {
  it('copies the previous month across year boundaries without modifying the original', async () => {
    await saveBudget({ month: '2026-12', amount: 3000.5 })
    await inheritPreviousBudget('2027-01')
    expect(await db.budgets.get('2027-01')).toEqual({ month: '2027-01', amount: 3000.5 })
    expect(await db.budgets.get('2026-12')).toEqual({ month: '2026-12', amount: 3000.5 })
    expect((await getBackupStatus()).changes).toBe(2)
  })

  it('does not overwrite an existing month, even on repeat clicks', async () => {
    await saveBudget({ month: '2026-10', amount: 3000 })
    await saveBudget({ month: '2026-11', amount: 2000 })
    await expect(inheritPreviousBudget('2026-11')).rejects.toThrow('已经设置预算')
    expect((await db.budgets.get('2026-11'))?.amount).toBe(2000)
  })

  it('does not fall back to an older budget if the immediately previous month is missing', async () => {
    await saveBudget({ month: '2026-09', amount: 3000 })
    await expect(inheritPreviousBudget('2026-11')).rejects.toThrow('上月尚未设置预算')
    expect(await db.budgets.get('2026-11')).toBeUndefined()
  })

  it('rejects invalid months and zero amounts after rounding', async () => {
    await expect(saveBudget({ month: '2026-99', amount: 100 })).rejects.toThrow('月份无效')
    await expect(saveBudget({ month: '2026-11', amount: 0.001 })).rejects.toThrow('预算金额')
  })
})

describe('category references', () => {
  it('renames only expenses, including all matching template and budget keys, as one revision', async () => {
    await saveTransaction(transaction)
    await saveTransaction({ ...transaction, id: 'other', type: 'income' })
    await saveBillTemplate({ ...transaction, name: '早餐', reminder: null }, 'create')
    for (const month of ['2026-10', '2026-11']) await saveCategoryBudget({ month, amount: 99, category: '餐饮' }, 'create')
    const before = await loadBackupSnapshot()
    await updateCategory('expense', { action: 'rename', name: '餐饮', next: ' 三餐 ' })
    const { data, revision } = await loadBackupSnapshot()
    expect(revision).toBe(before.revision + 1)
    expect(data.transactions.find(row => row.id === 't')).toEqual({ ...transaction, category: '三餐' })
    expect(data.transactions.find(row => row.id === 'other')?.category).toBe('餐饮')
    expect(data.billTemplates[0].category).toBe('三餐')
    expect(data.categoryBudgets.map(row => row.category)).toEqual(['三餐', '三餐'])
    expect(data.categoryConfig?.expense[0].name).toBe('三餐')
    await expect(updateCategory('expense', { action: 'rename', name: '三餐', next: '购物' })).rejects.toThrow('已存在')
    expect(await loadBackupSnapshot()).toEqual({ data, revision })
  })

  it('rolls back rewritten references when a budget key write fails', async () => {
    await saveTransaction(transaction)
    await saveCategoryBudget({ month: '2026-11', amount: 99, category: '餐饮' }, 'create')
    const before = await loadBackupSnapshot()
    vi.spyOn(db.categoryBudgets, 'bulkAdd').mockImplementationOnce(() => { throw new Error('写入失败') })
    await expect(updateCategory('expense', { action: 'rename', name: '餐饮', next: '三餐' })).rejects.toThrow('写入失败')
    expect(await loadBackupSnapshot()).toEqual(before)
  })

  it('restores manual settings and preserves local visibility on merge', async () => {
    await updateCategory('expense', { action: 'add', name: '宠物' })
    await updateCategory('income', { action: 'toggle', name: '工资' })
    const { data } = await loadBackupSnapshot()
    const file = parseBackup(serializeBackup(data))
    await clearAllData()
    expect((await loadLedgerSnapshot()).categoryConfig).toBeUndefined()
    await importBackupData(file, 'merge')
    expect((await loadLedgerSnapshot()).categoryConfig).toEqual(data.categoryConfig)
    await clearAllData()
    await importBackupData(file, 'restore')
    expect((await loadLedgerSnapshot()).categoryConfig).toEqual(data.categoryConfig)
    await updateCategory('income', { action: 'toggle', name: '工资' })
    await importBackupData(file, 'merge')
    expect((await loadLedgerSnapshot()).categoryConfig?.income[0]).toEqual({ name: '工资', hidden: false })
    await importBackupData(backup(), 'restore')
    expect((await loadLedgerSnapshot()).categoryConfig?.expense.at(-1)?.name).toBe('宠物')
  })
})

describe('batch writes', () => {
  const second = { ...transaction, id: 'two', category: '交通', amount: 0.01 }
  const salary = { ...transaction, id: 'salary', type: 'income' as const, includeInBudget: false, category: '工资' }
  beforeEach(async () => { await db.transactions.bulkAdd([transaction, second, salary]) })

  it('moves expenses out of the budget with one revision and preserves the balance and total', async () => {
    const before = await loadBackupSnapshot()
    await changeTransactions([transaction, second], { action: 'budget', includeInBudget: false })
    const { data, revision } = await loadBackupSnapshot()
    expect(revision).toBe(before.revision + 1)
    expect(data.transactions.every(row => !row.includeInBudget)).toBe(true)
    expect(summarizeDisposable(data.transactions, [], 0)).toEqual(summarizeDisposable(before.data.transactions, [], 0))
    await changeTransactions(data.transactions.filter(row => row.type === 'expense'), { action: 'budget', includeInBudget: true })
    expect((await loadBackupSnapshot()).data).toEqual(before.data)
  })

  it('rejects stale, mixed or hidden-category writes and never deletes a partial selection', async () => {
    await updateCategory('expense', { action: 'toggle', name: '购物' })
    const before = await loadBackupSnapshot()
    await expect(changeTransactions([transaction, salary], { action: 'category', category: '交通' })).rejects.toThrow('同一')
    await expect(changeTransactions([transaction, salary], { action: 'budget', includeInBudget: false })).rejects.toThrow('只有支出')
    await expect(changeTransactions([transaction], { action: 'category', category: '购物' })).rejects.toThrow('可见')
    await expect(changeTransactions([transaction, { ...second, amount: 100 }], { action: 'delete' })).rejects.toThrow('变更')
    await expect(changeTransactions([transaction, { ...salary, id: 'gone' }], { action: 'delete' })).rejects.toThrow('变更')
    expect(await loadBackupSnapshot()).toEqual(before)
  })

  it('changes only selected categories and deletes an explicitly confirmed mixed selection', async () => {
    await changeTransactions([transaction, second], { action: 'category', category: '娱乐' })
    expect(await db.transactions.get('two')).toEqual({ ...second, category: '娱乐' })
    expect(await db.transactions.get('salary')).toEqual(salary)
    await changeTransactions([{ ...transaction, category: '娱乐' }, salary], { action: 'delete' })
    expect(await listTransactions()).toEqual([{ ...second, category: '娱乐' }])
  })
})

describe('single deletion undo', () => {
  it('uses independent deadlines and restores the exact original row', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(10000)
    await saveTransaction(transaction)
    const other = { ...transaction, id: 'other', includeInBudget: false }
    await saveTransaction(other)
    const first = await deleteTransaction('t')
    now.mockReturnValue(12000)
    const second = await deleteTransaction('other')
    expect(await listTransactions()).toEqual([])
    now.mockReturnValue(15000)
    await expect(first.undo()).rejects.toThrow('时间已过')
    await second.undo()
    expect(await listTransactions()).toEqual([other])
    await expect(second.undo()).rejects.toThrow('账本已变更')
  })

  it('never overwrites a new row with the same ID or revives a cleared ledger', async () => {
    await saveTransaction(transaction)
    const first = await deleteTransaction('t')
    await saveTransaction({ ...transaction, amount: 99 })
    await expect(first.undo()).rejects.toThrow('账本已变更')
    expect((await listTransactions())[0].amount).toBe(99)
    const second = await deleteTransaction('t')
    await clearAllData()
    await expect(second.undo()).rejects.toThrow('账本已变更')
    expect(await listTransactions()).toEqual([])
  })
})

describe('category budgets', () => {
  const mealLimit = { month: '2026-11', category: '餐饮', amount: 200 }

  it('stores each month and category separately and prevents duplicate creation or stale edits', async () => {
    const results = await Promise.allSettled([saveCategoryBudget(mealLimit, 'create'), saveCategoryBudget(mealLimit, 'create')])
    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
    const previous = { ...mealLimit, month: '2026-10' }
    const travel = { ...mealLimit, category: '交通' }
    await saveCategoryBudget(previous, 'create')
    await saveCategoryBudget(travel, 'create')
    await saveCategoryBudget({ ...mealLimit, amount: 250.75 }, 'edit')
    expect(await db.categoryBudgets.get([mealLimit.month, mealLimit.category])).toEqual({ ...mealLimit, amount: 250.75 })
    await deleteCategoryBudget(mealLimit.month, mealLimit.category)
    await expect(saveCategoryBudget(mealLimit, 'edit')).rejects.toThrow('分类预算已删除')
    expect((await loadLedgerSnapshot()).categoryBudgets).toEqual([previous, travel])
  })

  it('backs up valid limits, preserving them when importing legacy data', async () => {
    await expect(saveCategoryBudget({ ...mealLimit, month: '2026-13' }, 'create')).rejects.toThrow('月份无效')
    await expect(saveCategoryBudget({ ...mealLimit, category: ' ' }, 'create')).rejects.toThrow('请选择预算分类')
    await expect(saveCategoryBudget({ ...mealLimit, amount: 0 }, 'create')).rejects.toThrow('分类预算金额')
    await ensureGeneralSavingsBucket()
    const before = await loadBackupSnapshot()
    await saveCategoryBudget(mealLimit, 'create')
    expect(await loadBackupSnapshot()).toEqual({ data: { ...before.data, categoryBudgets: [mealLimit] }, revision: before.revision + 1 })
    await importBackupData(backup(), 'restore')
    expect((await loadLedgerSnapshot()).categoryBudgets).toEqual([mealLimit])
    await clearAllData()
    expect((await loadLedgerSnapshot()).categoryBudgets).toEqual([])
  })
})
