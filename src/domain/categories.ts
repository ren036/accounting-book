import type { Transaction, TransactionType } from './transaction'

export const expenseCategories = ['餐饮', '购物', '娱乐', '通讯', '住房', '交通', '医疗', '学习', '转账', '旅行', '人情', '借出', '其他']
export const incomeCategories = ['工资', '奖金', '兼职', '红包', '利息', '其他']

type Category = { name: string; hidden: boolean }
export type CategoryConfig = Record<TransactionType, Category[]>
export type CategoryChange =
  | { action: 'add'; name: string }
  | { action: 'rename'; name: string; next: string }
  | { action: 'move'; name: string; direction: -1 | 1 }
  | { action: 'toggle'; name: string }

const visible = (name: string) => ({ name, hidden: false })
export const defaultConfig: CategoryConfig = {
  expense: expenseCategories.map(visible), income: incomeCategories.map(visible),
}

export function validateCategoryConfig(value: unknown): CategoryConfig {
  function list(items: unknown): Category[] {
    if (!Array.isArray(items)) throw new Error('分类设置格式不正确')
    const seen = new Set<string>()
    const result = items.map(item => {
      if (typeof item?.name !== 'string' || !item.name.trim() || typeof item.hidden !== 'boolean') throw new Error('分类设置格式不正确')
      if (seen.has(item.name)) throw new Error('分类名称重复')
      seen.add(item.name)
      return { name: item.name, hidden: item.hidden }
    })
    if (!result.some(item => !item.hidden)) throw new Error('请至少保留一个可见分类')
    return result
  }
  const config = value as Partial<CategoryConfig> | null
  return { expense: list(config?.expense), income: list(config?.income) }
}

type Reference = Pick<Transaction, 'category' | 'type'>
export function collectCategories(config: CategoryConfig = defaultConfig, transactions: Reference[] = [],
  templates: Reference[] = [], budgets: { category: string }[] = [], incoming?: CategoryConfig): CategoryConfig {
  const result = { expense: [...config.expense], income: [...config.income] }
  for (const type of ['expense', 'income'] as const) {
    const names = new Set(result[type].map(item => item.name))
    function add(name: string, hidden = false) {
      if (names.has(name)) return
      result[type].push({ name, hidden })
      names.add(name)
    }
    for (const item of incoming?.[type] ?? []) add(item.name, item.hidden)
    for (const rows of [transactions, templates]) {
      for (const row of rows) if (row.type === type) add(row.category)
    }
    if (type === 'expense') for (const row of budgets) add(row.category)
  }
  return result
}

export function changeCategory(config: CategoryConfig, type: TransactionType, change: CategoryChange): CategoryConfig {
  const items = [...config[type]]
  const index = items.findIndex(item => item.name === change.name)
  if (change.action !== 'add' && index < 0) throw new Error('分类已变更，请刷新后重试')
  if (change.action === 'add' || change.action === 'rename') {
    const name = (change.action === 'add' ? change.name : change.next).trim()
    if (!name) throw new Error('请输入分类名称')
    if (items.some(item => item.name === name)) throw new Error('该分类已存在')
    if (change.action === 'add') items.push(visible(name))
    else items[index] = { ...items[index], name }
  } else if (change.action === 'toggle') {
    items[index] = { ...items[index], hidden: !items[index].hidden }
  } else {
    const target = index + change.direction
    if (!items[target]) throw new Error('无法继续移动')
    items.splice(target, 0, ...items.splice(index, 1))
  }
  return validateCategoryConfig({ ...config, [type]: items })
}

export function visibleNames(categories: Category[]) {
  return categories.filter(item => !item.hidden).map(item => item.name)
}

export function frequentCategories(rows: Transaction[], type: TransactionType, names: string[], today: string) {
  const start = new Date(today + 'T00:00:00Z')
  start.setUTCDate(start.getUTCDate() - 29)
  const since = start.toISOString().slice(0, 10)
  const counts = new Map<string, number>()
  for (const row of rows) {
    if (row.type !== type || row.occurredAt < since || row.occurredAt.slice(0, 10) > today) continue
    counts.set(row.category, (counts.get(row.category) ?? 0) + 1)
  }
  return names.filter(name => counts.has(name)).sort((a, b) => counts.get(b)! - counts.get(a)!).slice(0, 4)
}

// Ledger snapshots are ordered by occurredAt, newest first.
export function recentNotes(rows: Transaction[], type: TransactionType, category: string) {
  const notes = new Set<string>()
  for (const row of rows) {
    if (row.type === type && row.category === category && row.note.trim()) notes.add(row.note.trim())
    if (notes.size === 3) break
  }
  return [...notes]
}
