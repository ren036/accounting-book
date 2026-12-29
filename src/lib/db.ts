import Dexie, { type Table } from 'dexie'
import type { Transaction } from '../domain/transaction'
import { changeCategory, collectCategories, validateCategoryConfig, visibleNames, type CategoryChange, type CategoryConfig } from '../domain/categories'
import { dueReminderDate, type BillTemplate, type BillTemplateDraft } from '../domain/templates'
import type { CategoryBudget, MonthlyBudget } from '../domain/budget'
import { calibrateOpeningDisposableBalance, createGeneralSavingsBucket, GENERAL_SAVINGS_BUCKET_ID, normalizeSavingsBucketStatus, type SavingsBucket, type SavingsMovement } from '../domain/savings'
import { getBucketBalance } from '../domain/savings'
import { isFullBackup, validateBackupData, type BackupData, type FullBackup } from './backup'
import { requireMoney, requireUniqueIds, validateBillTemplate, validateBudget, validateCategoryBudget, validateBucket, validateMovement, validateSavingsLedger, validateTransaction } from './dataValidation'
import { formatLocalDateTime, isSupportedOccurredAt, shiftMonth, todayInputValue } from './dates'

type StoredTransaction = Omit<Transaction, 'includeInBudget'> & {
  includeInBudget?: boolean
  createdAt?: string
  updatedAt?: string
  deletedAt?: string | null
  syncStatus?: string
}

type AppPreference = {
  key: string
  value: string
}

type LegacyLinkedTransaction = Transaction & { savingsMovementId?: string }
type LegacyLinkedMovement = SavingsMovement & { linkedTransactionId?: string }
type LegacySavingsBucket = Omit<SavingsBucket, 'status'> & { status: SavingsBucket['status'] | 'completed' | 'consumed' | 'archived' }

export class AccountingDatabase extends Dexie {
  transactions!: Table<Transaction, string>
  budgets!: Table<MonthlyBudget, string>
  categoryBudgets!: Table<CategoryBudget, [string, string]>
  preferences!: Table<AppPreference, string>
  savingsBuckets!: Table<SavingsBucket, string>
  savingsMovements!: Table<SavingsMovement, string>
  billTemplates!: Table<BillTemplate, string>

  constructor() {
    super('accounting-book')
    this.version(1).stores({
      transactions: 'id, type, category, occurredAt, updatedAt, syncStatus, deletedAt'
    })
    this.version(2).stores({
      transactions: 'id, type, category, occurredAt'
    }).upgrade(async (transaction) => {
      const table = transaction.table<StoredTransaction, string>('transactions')
      const records = await table.toArray()

      await table.clear()
      await table.bulkPut(
        records
          .filter((record) => record.deletedAt == null)
          .map((record) => ({
            id: record.id,
            type: record.type,
            amount: record.amount,
            category: record.category,
            note: record.note,
            occurredAt: record.occurredAt,
            includeInBudget: record.type === 'expense'
          }))
      )
    })
    this.version(3).stores({
      transactions: 'id, type, category, occurredAt',
      budgets: 'month'
    }).upgrade(async (transaction) => {
      await transaction.table<Transaction, string>('transactions').toCollection().modify((record) => {
        record.includeInBudget = record.type === 'expense'
      })
    })
    this.version(4).stores({
      transactions: 'id, type, category, occurredAt',
      budgets: 'month',
      preferences: 'key'
    })
    this.version(5).stores({
      transactions: 'id, type, category, occurredAt',
      budgets: 'month',
      preferences: 'key',
      savingsBuckets: 'id, kind, status, createdAt',
      savingsMovements: 'id, bucketId, type, occurredAt'
    })
    this.version(6).stores({
      transactions: 'id, type, category, occurredAt',
      budgets: 'month',
      preferences: 'key',
      savingsBuckets: 'id, kind, status, createdAt',
      savingsMovements: 'id, bucketId, type, occurredAt'
    }).upgrade(async (transaction) => {
      await transaction.table<LegacyLinkedTransaction, string>('transactions').toCollection().modify((record) => {
        delete record.savingsMovementId
      })
      await transaction.table<LegacyLinkedMovement, string>('savingsMovements').toCollection().modify((record) => {
        delete record.linkedTransactionId
      })
      await transaction.table<LegacySavingsBucket, string>('savingsBuckets').toCollection().modify((record) => {
        if (record.status === 'archived') record.status = 'completed'
      })
    })
    this.version(8).stores({
      transactions: 'id, type, category, occurredAt',
      budgets: 'month',
      preferences: 'key',
      savingsBuckets: 'id, kind, status, createdAt',
      savingsMovements: 'id, bucketId, type, occurredAt'
    })
    this.version(9).stores({
      transactions: 'id, type, category, occurredAt',
      budgets: 'month',
      preferences: 'key',
      savingsBuckets: 'id, kind, status, createdAt',
      savingsMovements: 'id, bucketId, type, occurredAt'
    }).upgrade(async (transaction) => {
      await transaction.table<LegacySavingsBucket, string>('savingsBuckets').toCollection().modify((record) => {
        record.status = normalizeSavingsBucketStatus(record.status)
      })
    })
    this.version(10).stores({
      transactions: 'id, type, category, occurredAt',
      budgets: 'month',
      preferences: 'key',
      savingsBuckets: 'id, kind, status, createdAt',
      savingsMovements: 'id, bucketId, type, occurredAt'
    }).upgrade(async (transaction) => {
      await transaction.table<Transaction, string>('transactions').toCollection().modify((record) => {
        record.occurredAt = stripLegacyTimezoneTime(record.occurredAt)
      })
      await transaction.table<SavingsMovement, string>('savingsMovements').toCollection().modify((record) => {
        record.occurredAt = stripLegacyTimezoneTime(record.occurredAt)
      })
      await transaction.table<SavingsBucket, string>('savingsBuckets').toCollection().modify((record) => {
        record.createdAt = stripLegacyTimezoneTime(record.createdAt)
      })
    })
    this.version(11).stores({ billTemplates: 'id' })
    this.version(12).stores({ categoryBudgets: '[month+category], month' })
  }
}

function stripLegacyTimezoneTime(value: string): string {
  return /^\d{4}-\d{2}-\d{2}T/.test(value) ? value.slice(0, 10) : value
}

export const db = new AccountingDatabase()

const ledgerTables = [db.transactions, db.budgets, db.categoryBudgets, db.preferences, db.savingsBuckets, db.savingsMovements, db.billTemplates]

async function incrementDataRevision(): Promise<void> {
  const revision = Number(await getPreference('data-revision') ?? 0) + 1
  await db.preferences.put({ key: 'data-revision', value: String(revision) })
}

async function mutateData(action: () => Promise<void>): Promise<void> {
  await db.transaction('rw', ledgerTables, async () => {
    await action()
    await incrementDataRevision()
  })
}

export async function listTransactions(): Promise<Transaction[]> {
  return db.transactions.orderBy('occurredAt').reverse().toArray()
}

export async function saveTransaction(transaction: Transaction): Promise<void> {
  const valid = validateTransaction(transaction)
  await mutateData(async () => { await db.transactions.put(valid) })
}

export async function saveBillTemplate(template: BillTemplateDraft, mode: 'create' | 'edit'): Promise<void> {
  const fields = validateBillTemplate({ ...template, lastHandledDate: null })
  await mutateData(async () => {
    const previous = await db.billTemplates.get(fields.id)
    if (mode === 'edit' && !previous) throw new Error('该模板已删除')
    if (mode === 'create' && previous) throw new Error('该模板已存在')
    const { reminder } = fields
    await db.billTemplates.put({
      ...fields,
      reminder: reminder && { ...reminder, paused: previous?.reminder?.paused ?? reminder.paused },
      lastHandledDate: previous?.lastHandledDate ?? null,
    })
  })
}

export async function setBillReminderPaused(id: string, paused: boolean): Promise<void> {
  await mutateData(async () => {
    const template = await db.billTemplates.get(id)
    if (!template?.reminder) throw new Error('该模板没有周期提醒')
    await db.billTemplates.put({ ...template, reminder: { ...template.reminder, paused } })
  })
}

export async function deleteBillTemplate(id: string): Promise<void> {
  await mutateData(async () => { await db.billTemplates.delete(id) })
}

async function requireDueBillTemplate(id: string, date: string, today: string): Promise<BillTemplate> {
  const template = await db.billTemplates.get(id)
  if (!template || dueReminderDate(template, today) !== date) throw new Error('这期提醒已处理、暂停或变更，请返回模板列表')
  return template
}

export async function confirmBillReminder(id: string, date: string, transaction: Transaction): Promise<void> {
  const valid = validateTransaction(transaction)
  const today = todayInputValue()
  if (valid.occurredAt.slice(0, 10) > today) throw new Error('请选择今天或更早的入账日期')
  await mutateData(async () => {
    const template = await requireDueBillTemplate(id, date, today)
    await db.transactions.add(valid)
    await db.billTemplates.put({ ...template, lastHandledDate: date })
  })
}

export async function skipBillReminder(id: string, date: string): Promise<void> {
  await mutateData(async () => {
    const template = await requireDueBillTemplate(id, date, todayInputValue())
    await db.billTemplates.put({ ...template, lastHandledDate: date })
  })
}

export async function importNewTransactions(transactions: Transaction[]): Promise<{ added: number; skipped: number }> {
  const valid = transactions.map(validateTransaction)
  requireUniqueIds(valid, '账单')
  return db.transaction('rw', [db.transactions, db.preferences], async () => {
    const existing = await db.transactions.bulkGet(valid.map(({ id }) => id))
    const pending = valid.filter((_, index) => !existing[index])
    if (pending.length > 0) {
      await db.transactions.bulkAdd(pending)
      await incrementDataRevision()
    }
    return { added: pending.length, skipped: valid.length - pending.length }
  })
}

export type BatchChange =
  | { action: 'category'; category: string }
  | { action: 'budget'; includeInBudget: boolean }
  | { action: 'delete' }

export async function changeTransactions(selected: Transaction[], change: BatchChange) {
  if (!selected.length) throw new Error('请选择账单')
  requireUniqueIds(selected, '账单')
  const ids = selected.map(row => row.id)
  await mutateData(async () => {
    // Recheck the confirmed rows inside the same write transaction, including concurrent edits.
    const rows = (await db.transactions.bulkGet(ids)).map((row, index) => {
      const expected = selected[index]
      if (!row || row.type !== expected.type || row.category !== expected.category || row.amount !== expected.amount ||
        row.occurredAt !== expected.occurredAt || row.note !== expected.note || row.includeInBudget !== expected.includeInBudget) {
        throw new Error('所选账单已变更，请刷新后重新选择')
      }
      return row
    })
    if (change.action === 'delete') {
      await db.transactions.bulkDelete(ids)
    } else if (change.action === 'budget') {
      if (rows.some(row => row.type !== 'expense')) throw new Error('只有支出可以调整预算归属')
      await db.transactions.bulkPut(rows.map(row => ({ ...row, includeInBudget: change.includeInBudget })))
    } else {
      const type = rows[0].type
      if (rows.some(row => row.type !== type)) throw new Error('请选择同一收支类型的账单')
      if (!visibleNames((await currentCategories())[type]).includes(change.category)) throw new Error('请选择可见分类')
      await db.transactions.bulkPut(rows.map(row => ({ ...row, category: change.category })))
    }
  })
}

// Only the callback holds a deleted row. Invalidate it across ledger replacements or renames.
async function invalidateUndo() {
  await setPreference('undo-generation', String(Number(await getPreference('undo-generation')) + 1))
}

export async function deleteTransaction(id: string) {
  const { row, generation } = await db.transaction('rw', [db.transactions, db.preferences], async () => {
    const row = await db.transactions.get(id)
    if (!row) throw new Error('这笔账单已删除')
    await db.transactions.delete(id)
    await incrementDataRevision()
    return { row, generation: await getPreference('undo-generation') }
  })
  const expiresAt = Date.now() + 5000
  return { row, expiresAt, undo: async () => {
    if (Date.now() >= expiresAt) throw new Error('撤销时间已过')
    await mutateData(async () => {
      if (generation !== await getPreference('undo-generation') || await db.transactions.get(id)) {
        throw new Error('账本已变更，无法撤销')
      }
      await db.transactions.add(row)
    })
  } }
}

async function readCategoryConfig() {
  const raw = await getPreference('category-config')
  return raw === null ? undefined : validateCategoryConfig(JSON.parse(raw))
}

async function currentCategories(incoming?: CategoryConfig) {
  const local = await readCategoryConfig()
  // On first import, don't let built-in defaults override a saved order or unhide categories.
  if (incoming && !local) return incoming
  return collectCategories(local, await listTransactions(), await db.billTemplates.toArray(),
    await db.categoryBudgets.toArray(), incoming)
}

export async function updateCategory(type: Transaction['type'], change: CategoryChange) {
  await mutateData(async () => {
    const config = changeCategory(await currentCategories(), type, change)
    if (change.action === 'rename') {
      const name = change.name
      const category = change.next.trim()
      await db.transactions.where('category').equals(name).and(row => row.type === type).modify({ category })
      await db.billTemplates.filter(row => row.type === type && row.category === name).modify({ category })
      if (type === 'expense') {
        const budgets = await db.categoryBudgets.filter(row => row.category === name).toArray()
        await db.categoryBudgets.bulkDelete(budgets.map(row => [row.month, name]))
        await db.categoryBudgets.bulkAdd(budgets.map(row => ({ ...row, category })))
      }
      await invalidateUndo()
    }
    await setPreference('category-config', JSON.stringify(config))
  })
}

export async function clearAllData(): Promise<void> {
  await db.transaction('rw', ledgerTables, async () => {
    await invalidateUndo()
    await db.preferences.delete('category-config')
    await db.transactions.clear()
    await db.budgets.clear()
    await db.categoryBudgets.clear()
    await db.savingsBuckets.clear()
    await db.savingsMovements.clear()
    await db.billTemplates.clear()
    await ensureGeneralSavingsBucket()
    // Keep revisions monotonic if a previously opened export finishes after the reset.
    const revision = Number(await getPreference('data-revision') ?? 0) + 1
    await db.preferences.bulkDelete(['opening-disposable-balance', 'last-export-at', 'last-export-revision', 'last-json-at', 'last-json-revision'])
    await db.preferences.put({ key: 'data-revision', value: String(revision) })
  })
}

export async function listSavingsBuckets(): Promise<SavingsBucket[]> {
  return db.savingsBuckets.orderBy('createdAt').toArray()
}

export async function ensureGeneralSavingsBucket(): Promise<SavingsBucket> {
  return db.transaction('rw', db.savingsBuckets, async () => {
    const existing = await db.savingsBuckets.get(GENERAL_SAVINGS_BUCKET_ID)
    if (existing) return existing
    const bucket = createGeneralSavingsBucket()
    await db.savingsBuckets.put(bucket)
    return bucket
  })
}

export async function saveSavingsBucket(value: SavingsBucket): Promise<void> {
  const bucket = validateBucket(value)
  await mutateData(async () => {
    const previous = await db.savingsBuckets.get(bucket.id)
    if (previous && previous.kind !== bucket.kind) throw new Error('不能修改储蓄类型')
    if (previous && previous.status !== 'active' && previous.status !== bucket.status) throw new Error('已结束的专项不能修改状态')
    if (!previous && bucket.status !== 'active') throw new Error('新建专项必须为存钱中')
    if (previous?.status === 'active' && bucket.status === 'cancelled') {
      const movements = await db.savingsMovements.where('bucketId').equals(bucket.id).toArray()
      const balance = getBucketBalance(movements, bucket.id)
      const refundDate = movements.reduce((latest, movement) => movement.occurredAt > latest ? movement.occurredAt : latest, formatLocalDateTime())
      if (balance > 0) await db.savingsMovements.put({
        id: crypto.randomUUID(), bucketId: bucket.id, type: 'withdrawal', amount: balance,
        occurredAt: refundDate, note: '取消专项自动退回',
      })
    }
    await db.savingsBuckets.put(bucket)
    validateSavingsLedger(await db.savingsBuckets.toArray(), await db.savingsMovements.toArray())
  })
}

export async function listSavingsMovements(): Promise<SavingsMovement[]> {
  return db.savingsMovements.orderBy('occurredAt').reverse().toArray()
}

export async function saveSavingsMovement(value: SavingsMovement): Promise<void> {
  const movement = validateMovement(value)
  await mutateData(async () => {
    const bucket = await db.savingsBuckets.get(movement.bucketId)
    if (!bucket || bucket.status !== 'active') throw new Error('已结束或不存在的专项不能存取')
    const previous = await db.savingsMovements.get(movement.id)
    if (previous && previous.bucketId !== movement.bucketId) throw new Error('不能修改流水所属储蓄')
    await changeSavingsMovements(bucket, async () => { await db.savingsMovements.put(movement) })
  })
}

export async function deleteSavingsMovement(id: string): Promise<void> {
  await mutateData(async () => {
    const movement = await db.savingsMovements.get(id)
    if (!movement) return
    const bucket = await db.savingsBuckets.get(movement.bucketId)
    if (!bucket || bucket.status !== 'active') throw new Error('已结束的专项不能删除流水')
    await changeSavingsMovements(bucket, () => db.savingsMovements.delete(id))
  })
}

async function changeSavingsMovements(bucket: SavingsBucket, change: () => Promise<void>) {
  const records = db.savingsMovements.where('bucketId').equals(bucket.id)
  const previousBalance = bucket.targetAmount ? getBucketBalance(await records.toArray(), bucket.id) : 0
  await change()
  const updated = await records.toArray()
  validateSavingsLedger([bucket], updated)
  const updatedBalance = getBucketBalance(updated, bucket.id)
  if (bucket.targetAmount && updatedBalance > bucket.targetAmount && updatedBalance > previousBalance) {
    throw new Error('变更后将超过专项目标金额')
  }
}

export async function calibrateDisposableBalance(value: number): Promise<void> {
  const desired = requireMoney(value, '当前实际金额', false)
  await mutateData(async () => {
    const [transactions, movements] = await Promise.all([db.transactions.toArray(), db.savingsMovements.toArray()])
    const opening = requireMoney(calibrateOpeningDisposableBalance(transactions, movements, desired), '初始余额', false)
    await db.preferences.put({ key: 'opening-disposable-balance', value: String(opening) })
  })
}

export async function listBudgets(): Promise<MonthlyBudget[]> {
  return db.budgets.orderBy('month').reverse().toArray()
}

export async function saveBudget(budget: MonthlyBudget): Promise<void> {
  const valid = validateBudget(budget)
  await mutateData(async () => { await db.budgets.put(valid) })
}

export async function inheritPreviousBudget(month: string): Promise<void> {
  if (!isSupportedOccurredAt(`${month}-01`)) throw new Error('预算月份无效')
  await mutateData(async () => {
    if (await db.budgets.get(month)) throw new Error('这个月已经设置预算，请直接修改金额')
    const previous = await db.budgets.get(shiftMonth(month, -1))
    if (!previous) throw new Error('上月尚未设置预算')
    await db.budgets.put({ month, amount: requireMoney(previous.amount, '上月预算金额') })
  })
}

export async function deleteBudget(month: string): Promise<void> {
  await mutateData(async () => { await db.budgets.delete(month) })
}

export async function saveCategoryBudget(budget: CategoryBudget, mode: 'create' | 'edit'): Promise<void> {
  const { month, category, amount } = validateCategoryBudget(budget)
  await mutateData(async () => {
    const previous = await db.categoryBudgets.get([month, category])
    if (mode === 'create' && previous) throw new Error('本月已设置该分类的预算，请直接编辑')
    if (mode === 'edit' && !previous) throw new Error('该分类预算已删除')
    await db.categoryBudgets.put({ month, category, amount })
  })
}

export async function deleteCategoryBudget(month: string, category: string): Promise<void> {
  await mutateData(async () => { await db.categoryBudgets.delete([month, category]) })
}

export async function getPreference(key: string): Promise<string | null> {
  return (await db.preferences.get(key))?.value ?? null
}

export async function setPreference(key: string, value: string | null): Promise<void> {
  if (key === 'opening-disposable-balance') {
    requireMoney(Number(value), '初始余额', false)
    await mutateData(async () => { await db.preferences.put({ key, value: String(Number(value)) }) })
    return
  }
  if (value === null) {
    await db.preferences.delete(key)
    return
  }
  await db.preferences.put({ key, value })
}

export type ImportMode = 'merge' | 'restore'

export type LedgerSnapshot = {
  categoryConfig?: CategoryConfig
  transactions: Transaction[]
  budgets: MonthlyBudget[]
  categoryBudgets: CategoryBudget[]
  billTemplates: BillTemplate[]
  savingsBuckets: SavingsBucket[]
  savingsMovements: SavingsMovement[]
  openingDisposableBalance: number
  savingsAmountsHidden: boolean
}

export async function loadLedgerSnapshot(): Promise<LedgerSnapshot> {
  return db.transaction('r', ledgerTables, async () => {
    const [transactions, budgets, categoryBudgets, billTemplates, savingsBuckets, savingsMovements, opening, hidden] = await Promise.all([
      listTransactions(), listBudgets(), db.categoryBudgets.toArray(), db.billTemplates.toArray(), listSavingsBuckets(), listSavingsMovements(),
      getPreference('opening-disposable-balance'), getPreference('savings-amounts-hidden'),
    ])
    const openingDisposableBalance = Number(opening ?? 0)
    if (!Number.isFinite(openingDisposableBalance)) throw new Error('本机初始余额无效')
    return { transactions, budgets, categoryBudgets, billTemplates, savingsBuckets, savingsMovements, openingDisposableBalance,
      categoryConfig: await readCategoryConfig(), savingsAmountsHidden: hidden === 'true' }
  })
}

export async function importBackupData(value: BackupData, mode: ImportMode): Promise<void> {
  const data = validateBackupData(value)
  await mutateData(async () => {
    if (mode === 'restore') {
      await invalidateUndo()
      await db.transactions.clear()
      await db.savingsBuckets.clear()
      await db.savingsMovements.clear()
      await db.preferences.put({ key: 'opening-disposable-balance', value: String(data.openingDisposableBalance) })
    }
    if (isFullBackup(data)) {
      if (data.categoryConfig) {
        const config = mode === 'restore' ? data.categoryConfig : await currentCategories(data.categoryConfig)
        await setPreference('category-config', JSON.stringify(config))
      } else if (mode === 'restore') {
        await db.preferences.delete('category-config')
      }
      if (mode === 'restore') {
        await db.budgets.clear()
        await db.categoryBudgets.clear()
        await db.billTemplates.clear()
        await db.budgets.bulkPut(data.budgets)
        await db.categoryBudgets.bulkPut(data.categoryBudgets)
        await db.billTemplates.bulkPut(data.billTemplates)
      } else {
        // Keep local limits and reminder progress on key conflicts.
        await addMissing(db.budgets, data.budgets, (item) => item.month)
        await addMissing(db.categoryBudgets, data.categoryBudgets, (item): [string, string] => [item.month, item.category])
        await addMissing(db.billTemplates, data.billTemplates, (item) => item.id)
      }
    }
    await db.transactions.bulkPut(data.transactions)
    await db.savingsBuckets.bulkPut(data.savingsBuckets)
    await db.savingsMovements.bulkPut(data.savingsMovements)
    await ensureGeneralSavingsBucket()
    validateSavingsLedger(await db.savingsBuckets.toArray(), await db.savingsMovements.toArray())
  })
}

async function addMissing<T, K>(table: Table<T, K>, records: T[], key: (record: T) => K) {
  const existing = await table.bulkGet(records.map(key))
  await table.bulkAdd(records.filter((_, index) => existing[index] === undefined))
}

export async function loadBackupSnapshot(): Promise<{ data: FullBackup; revision: number }> {
  return db.transaction('r', ledgerTables, async () => ({
    data: {
      categoryConfig: await readCategoryConfig(),
      budgets: await listBudgets(), categoryBudgets: await db.categoryBudgets.toArray(), billTemplates: await db.billTemplates.toArray(),
      transactions: await listTransactions(), savingsBuckets: await listSavingsBuckets(), savingsMovements: await listSavingsMovements(),
      openingDisposableBalance: Number(await getPreference('opening-disposable-balance') ?? 0),
    },
    revision: Number(await getPreference('data-revision') ?? 0),
  }))
}

export async function recordBackupExport(revision: number, format: 'json' | 'xlsx' = 'json'): Promise<void> {
  await db.transaction('rw', db.preferences, async () => {
    const timestamp = formatLocalDateTime()
    await db.preferences.put({ key: 'last-export-at', value: timestamp })
    if (format === 'json' && revision >= Number(await getPreference('last-json-revision') ?? 0)) {
      await db.preferences.bulkPut([
        { key: 'last-json-at', value: timestamp },
        { key: 'last-json-revision', value: String(revision) },
      ])
    }
  })
}

export async function getBackupStatus() {
  return db.transaction('r', db.preferences, async () => ({
    lastExportAt: await getPreference('last-export-at'),
    lastJsonAt: await getPreference('last-json-at'),
    changes: Math.max(0, Number(await getPreference('data-revision') ?? 0) - Number(await getPreference('last-json-revision') ?? 0)),
  }))
}
