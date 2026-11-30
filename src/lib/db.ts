import Dexie, { type Table } from 'dexie'
import type { Transaction } from '../domain/transaction'
import type { MonthlyBudget } from '../domain/budget'
import { createGeneralSavingsBucket, GENERAL_SAVINGS_BUCKET_ID, normalizeSavingsBucketStatus, type SavingsBucket, type SavingsMovement } from '../domain/savings'
import { getBucketBalance } from '../domain/savings'
import { validateBackupData, type BackupData } from './backup'
import { requireMoney, validateBucket, validateMovement, validateSavingsLedger, validateTransaction } from './dataValidation'
import { formatLocalDateTime, isSupportedOccurredAt, shiftMonth } from './dates'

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
  preferences!: Table<AppPreference, string>
  savingsBuckets!: Table<SavingsBucket, string>
  savingsMovements!: Table<SavingsMovement, string>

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
  }
}

function stripLegacyTimezoneTime(value: string): string {
  return /^\d{4}-\d{2}-\d{2}T/.test(value) ? value.slice(0, 10) : value
}

export const db = new AccountingDatabase()

async function mutateData(action: () => Promise<void>): Promise<void> {
  await db.transaction('rw', [db.transactions, db.savingsBuckets, db.savingsMovements, db.preferences], async () => {
    await action()
    const revision = Number(await getPreference('data-revision') ?? 0) + 1
    await db.preferences.put({ key: 'data-revision', value: String(revision) })
  })
}

export async function listTransactions(): Promise<Transaction[]> {
  return db.transactions.orderBy('occurredAt').reverse().toArray()
}

export async function saveTransaction(transaction: Transaction): Promise<void> {
  const valid = validateTransaction(transaction)
  await mutateData(async () => { await db.transactions.put(valid) })
}

export async function saveTransactions(transactions: Transaction[]): Promise<void> {
  const valid = transactions.map(validateTransaction)
  await mutateData(async () => { await db.transactions.bulkPut(valid) })
}

export async function deleteTransaction(id: string): Promise<void> {
  await mutateData(async () => { await db.transactions.delete(id) })
}

export async function clearAllData(): Promise<void> {
  await db.transaction('rw', db.transactions, db.budgets, db.preferences, db.savingsBuckets, db.savingsMovements, async () => {
    await db.transactions.clear()
    await db.budgets.clear()
    await db.preferences.clear()
    await db.savingsBuckets.clear()
    await db.savingsMovements.clear()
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
      const balance = getBucketBalance(await db.savingsMovements.where('bucketId').equals(bucket.id).toArray(), bucket.id)
      if (balance > 0) await db.savingsMovements.put({
        id: crypto.randomUUID(), bucketId: bucket.id, type: 'withdrawal', amount: balance,
        occurredAt: formatLocalDateTime(), note: '取消专项自动退回',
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
    await db.savingsMovements.put(movement)
    const movements = await db.savingsMovements.toArray()
    validateSavingsLedger(await db.savingsBuckets.toArray(), movements)
    if (movement.type === 'deposit' && bucket.targetAmount && getBucketBalance(movements, bucket.id) > bucket.targetAmount) throw new Error('存入后将超过目标金额')
  })
}

export async function deleteSavingsMovement(id: string): Promise<void> {
  await mutateData(async () => {
    const movement = await db.savingsMovements.get(id)
    if (!movement) return
    const bucket = await db.savingsBuckets.get(movement.bucketId)
    if (!bucket || bucket.status !== 'active') throw new Error('已结束的专项不能删除流水')
    await db.savingsMovements.delete(id)
    validateSavingsLedger(await db.savingsBuckets.toArray(), await db.savingsMovements.toArray())
  })
}

export async function listBudgets(): Promise<MonthlyBudget[]> {
  return db.budgets.orderBy('month').reverse().toArray()
}

export async function saveBudget(budget: MonthlyBudget): Promise<void> {
  if (!isSupportedOccurredAt(`${budget.month}-01`)) throw new Error('预算月份无效')
  await db.budgets.put({ month: budget.month, amount: requireMoney(budget.amount, '预算金额') })
}

export async function inheritPreviousBudget(month: string): Promise<void> {
  if (!isSupportedOccurredAt(`${month}-01`)) throw new Error('预算月份无效')
  await db.transaction('rw', db.budgets, async () => {
    if (await db.budgets.get(month)) throw new Error('这个月已经设置预算，请直接修改金额')
    const previous = await db.budgets.get(shiftMonth(month, -1))
    if (!previous) throw new Error('上月尚未设置预算')
    await db.budgets.put({ month, amount: requireMoney(previous.amount, '上月预算金额') })
  })
}

export async function deleteBudget(month: string): Promise<void> {
  await db.budgets.delete(month)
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

export async function importBackupData(value: BackupData, mode: ImportMode): Promise<void> {
  const data = validateBackupData(value)
  await mutateData(async () => {
    if (mode === 'restore') {
      await db.transactions.clear()
      await db.savingsBuckets.clear()
      await db.savingsMovements.clear()
      await db.preferences.put({ key: 'opening-disposable-balance', value: String(data.openingDisposableBalance) })
    }
    await db.transactions.bulkPut(data.transactions)
    await db.savingsBuckets.bulkPut(data.savingsBuckets)
    await db.savingsMovements.bulkPut(data.savingsMovements)
    validateSavingsLedger(await db.savingsBuckets.toArray(), await db.savingsMovements.toArray())
  })
}

export async function loadBackupSnapshot(): Promise<{ data: BackupData; revision: number }> {
  return db.transaction('r', [db.transactions, db.savingsBuckets, db.savingsMovements, db.preferences], async () => ({
    data: {
      transactions: await listTransactions(), savingsBuckets: await listSavingsBuckets(), savingsMovements: await listSavingsMovements(),
      openingDisposableBalance: Number(await getPreference('opening-disposable-balance') ?? 0),
    },
    revision: Number(await getPreference('data-revision') ?? 0),
  }))
}

export async function recordBackupExport(revision: number): Promise<void> {
  await db.transaction('rw', db.preferences, async () => {
    await db.preferences.bulkPut([
      { key: 'last-export-at', value: formatLocalDateTime() },
      { key: 'last-export-revision', value: String(revision) },
    ])
  })
}

export async function getBackupStatus() {
  return db.transaction('r', db.preferences, async () => ({
    lastExportAt: await getPreference('last-export-at'),
    changes: Math.max(0, Number(await getPreference('data-revision') ?? 0) - Number(await getPreference('last-export-revision') ?? 0)),
  }))
}
