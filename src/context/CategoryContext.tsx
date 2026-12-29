import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { collectCategories, defaultConfig, visibleNames } from '../domain/categories'
import type { Transaction } from '../domain/transaction'
import { useAppData } from './AppDataContext'

function categoryOptions(config = defaultConfig, transactions: Transaction[] = []) {
  return {
    config, transactions,
    expense: visibleNames(config.expense),
    income: visibleNames(config.income),
  }
}

const CategoryContext = createContext(categoryOptions())

export function CategoryProvider({ children }: { children: ReactNode }) {
  const { categoryConfig, transactions, billTemplates, categoryBudgets } = useAppData()
  const value = useMemo(() => categoryOptions(
    collectCategories(categoryConfig, transactions, billTemplates, categoryBudgets), transactions,
  ), [categoryConfig, transactions, billTemplates, categoryBudgets])
  return <CategoryContext.Provider value={value}>{children}</CategoryContext.Provider>
}

export function useCategories() {
  return useContext(CategoryContext)
}
