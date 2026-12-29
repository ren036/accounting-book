import { describe, expect, it } from 'vitest'
import { changeCategory, collectCategories, defaultConfig, frequentCategories, recentNotes, validateCategoryConfig, visibleNames } from './categories'
import type { Transaction } from './transaction'

const row: Transaction = { id: 't', type: 'expense', amount: 1, category: '餐饮', note: '午饭', occurredAt: '2026-03-01', includeInBudget: true }

describe('category options', () => {
  it('combines imported names, templates and budgets with manual ordering, including hidden names', () => {
    const config = collectCategories(defaultConfig, [{ ...row, category: '进口' }], [{ type: 'income', category: '补贴' }], [{ category: '水费' }])
    expect(visibleNames(config.expense).slice(-2)).toEqual(['进口', '水费'])
    expect(visibleNames(config.income).at(-1)).toBe('补贴')
    const moved = changeCategory(config, 'expense', { action: 'move', name: '购物', direction: -1 })
    expect(visibleNames(moved.expense)[0]).toBe('购物')
    const hidden = changeCategory(moved, 'expense', { action: 'toggle', name: '餐饮' })
    expect(visibleNames(collectCategories(hidden, [row]).expense)).not.toContain('餐饮')
    expect(visibleNames(changeCategory(hidden, 'expense', { action: 'toggle', name: '餐饮' }).expense)[1]).toBe('餐饮')
  })

  it('rejects blanks, duplicate names, bad backups and hiding the last option', () => {
    expect(() => changeCategory(defaultConfig, 'expense', { action: 'add', name: ' 餐饮 ' })).toThrow('已存在')
    expect(() => changeCategory(defaultConfig, 'income', { action: 'add', name: ' ' })).toThrow('名称')
    expect(() => validateCategoryConfig({ ...defaultConfig, income: [{ name: 'a', hidden: 1 }] })).toThrow('格式')
    expect(() => changeCategory({ ...defaultConfig, income: defaultConfig.income.slice(0, 1) }, 'income', { action: 'toggle', name: '工资' })).toThrow('可见')
  })

  it('counts 30 inclusive calendar days, resolving ties in manual order and excluding hidden names', () => {
    const rows: Transaction[] = [
      row, { ...row, category: '交通' }, { ...row, category: '交通', occurredAt: '2026-01-31 00:00:00' },
      { ...row, occurredAt: '2026-01-30 23:59:59' }, { ...row, occurredAt: '2026-03-02' }, { ...row, type: 'income' },
      ...['隐藏', '住房', '娱乐', '旅行'].map(category => ({ ...row, category })),
    ]
    expect(frequentCategories(rows, 'expense', ['餐饮', '住房', '娱乐', '旅行', '交通'], '2026-03-01')).toEqual(['交通', '餐饮', '住房', '娱乐'])
  })

  it('suggests the three latest distinct nonempty notes for this category and direction', () => {
    expect(recentNotes([row, { ...row, type: 'income', note: '补贴' }, { ...row, category: '交通', note: '车费' },
      ...[' 午饭 ', ' ', '早餐', '聚餐', '水果'].map(note => ({ ...row, note }))], 'expense', '餐饮')).toEqual(['午饭', '早餐', '聚餐'])
  })
})
