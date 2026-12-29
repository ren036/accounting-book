import { validateCategoryConfig, type CategoryConfig } from '../domain/categories'
import type { CategoryBudget, MonthlyBudget } from '../domain/budget'
import type { BillTemplate } from '../domain/templates'
import { type SavingsBucket, type SavingsMovement } from '../domain/savings'
import type { Transaction } from '../domain/transaction'
import { formatLocalDateTime } from './dates'
import { requireDate, requireMoney, requireUniqueIds, validateBillTemplate, validateBudget, validateCategoryBudget, validateBucket, validateMovement, validateSavingsLedger, validateTransaction } from './dataValidation'

type CoreBackup = {
  transactions: Transaction[]
  savingsBuckets: SavingsBucket[]
  savingsMovements: SavingsMovement[]
  openingDisposableBalance: number
}

export type FullBackup = CoreBackup & {
  categoryConfig?: CategoryConfig
  budgets: MonthlyBudget[]
  categoryBudgets: CategoryBudget[]
  billTemplates: BillTemplate[]
}

export type BackupData = CoreBackup | FullBackup

export function isFullBackup(data: BackupData): data is FullBackup {
  return 'budgets' in data
}

export function serializeBackup(data: FullBackup): string {
  const validated = validateBackupData(data)
  if (!isFullBackup(validated)) throw new Error('无法导出不完整的账本')
  return JSON.stringify({ version: 3, exportedAt: formatLocalDateTime(), ...validated }, null, 2)
}

export function parseBackup(content: string): BackupData {
  const parsed: unknown = JSON.parse(content)
  if (!parsed || typeof parsed !== 'object' || !('version' in parsed) || !('exportedAt' in parsed)
    || (parsed.version !== 2 && parsed.version !== 3)) throw new Error('备份文件格式不正确')
  requireDate(parsed.exportedAt)
  const data = validateBackupData(parsed)
  if ((parsed.version === 3) !== isFullBackup(data)) throw new Error('备份版本与预算、模板数据不匹配')
  return data
}

export function validateBackupData(value: unknown): BackupData {
  if (!value || typeof value !== 'object') throw new Error('备份文件格式不正确')
  const data = value as Record<string, unknown>
  if (!Array.isArray(data.transactions) || !Array.isArray(data.savingsBuckets) || !Array.isArray(data.savingsMovements)) throw new Error('备份缺少账单或储蓄数据')
  const result = {
    transactions: data.transactions.map(validateTransaction),
    savingsBuckets: data.savingsBuckets.map(validateBucket),
    savingsMovements: data.savingsMovements.map(validateMovement),
    openingDisposableBalance: requireMoney(data.openingDisposableBalance, '初始余额', false),
  }
  requireUniqueIds(result.transactions, '账单')
  requireUniqueIds(result.savingsBuckets, '储蓄目标')
  requireUniqueIds(result.savingsMovements, '储蓄流水')
  validateSavingsLedger(result.savingsBuckets, result.savingsMovements)
  // An absent collection in a legacy backup must never mean “clear this table”.
  if (!('budgets' in data || 'categoryBudgets' in data || 'billTemplates' in data || 'categoryConfig' in data)) return result
  if (!Array.isArray(data.budgets) || !Array.isArray(data.categoryBudgets) || !Array.isArray(data.billTemplates)) {
    throw new Error('完整备份缺少预算或模板数据')
  }
  const budgets = data.budgets.map(validateBudget)
  const categoryBudgets = data.categoryBudgets.map(validateCategoryBudget)
  const billTemplates = data.billTemplates.map(validateBillTemplate)
  requireUniqueIds(budgets.map(({ month }) => ({ id: month })), '总预算')
  requireUniqueIds(categoryBudgets.map(({ month, category }) => ({ id: JSON.stringify([month, category]) })), '分类预算')
  requireUniqueIds(billTemplates, '模板')
  const config = data.categoryConfig !== undefined ? { categoryConfig: validateCategoryConfig(data.categoryConfig) } : {}
  return { ...result, budgets, categoryBudgets, billTemplates, ...config }
}
