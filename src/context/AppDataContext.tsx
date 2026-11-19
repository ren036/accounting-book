import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Transaction } from '../domain/transaction'
import type { MonthlyBudget } from '../domain/budget'
import { deleteTransaction, ensureGeneralSavingsBucket, getPreference, listBudgets, listSavingsBuckets, listSavingsMovements, listTransactions, setPreference } from '../lib/db'
import type { SavingsBucket, SavingsMovement } from '../domain/savings'

type AppDataContextValue = {
  transactions: Transaction[]
  budgets: MonthlyBudget[]
  savingsBuckets: SavingsBucket[]
  savingsMovements: SavingsMovement[]
  openingDisposableBalance: number
  savingsAmountsHidden: boolean
  balanceCardBackground: string | null
  initialLoading: boolean
  startupError: string | null
  retryStartup: () => Promise<void>
  toggleSavingsAmountsHidden: () => Promise<void>
  reloadTransactions: () => Promise<void>
  reloadBudgets: () => Promise<void>
  reloadSavings: () => Promise<void>
  reloadAllData: () => Promise<void>
  handleOpeningBalanceChange: (value: number) => Promise<void>
  handleBalanceCardBackgroundChange: (value: string | null) => Promise<void>
  removeTransaction: (id: string) => Promise<void>
}

const AppDataContext = createContext<AppDataContextValue | null>(null)

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [budgets, setBudgets] = useState<MonthlyBudget[]>([])
  const [savingsBuckets, setSavingsBuckets] = useState<SavingsBucket[]>([])
  const [savingsMovements, setSavingsMovements] = useState<SavingsMovement[]>([])
  const [openingDisposableBalance, setOpeningDisposableBalance] = useState(0)
  const [savingsAmountsHidden, setSavingsAmountsHidden] = useState(false)
  const [balanceCardBackground, setBalanceCardBackground] = useState<string | null>(null)
  const [initialLoading, setInitialLoading] = useState(true)
  const [startupError, setStartupError] = useState<string | null>(null)
  const starting = useRef(false)

  async function reloadTransactions() { setTransactions(await listTransactions()) }

  async function reloadSavings() {
    await ensureGeneralSavingsBucket()
    const [buckets, movements, openingBalanceText, amountsHiddenText] = await Promise.all([
      listSavingsBuckets(), listSavingsMovements(), getPreference('opening-disposable-balance'), getPreference('savings-amounts-hidden')
    ])
    setSavingsBuckets(buckets)
    setSavingsMovements(movements)
    setOpeningDisposableBalance(Number(openingBalanceText ?? 0))
    setSavingsAmountsHidden(amountsHiddenText === 'true')
  }

  async function reloadBudgets() { setBudgets(await listBudgets()) }

  const reloadAllData = useCallback(async () => {
    await ensureGeneralSavingsBucket()
    const [nextTransactions, nextBudgets, nextBuckets, nextMovements, opening, hidden, background] = await Promise.all([
      listTransactions(), listBudgets(), listSavingsBuckets(), listSavingsMovements(),
      getPreference('opening-disposable-balance'), getPreference('savings-amounts-hidden'), getPreference('balance-card-background'),
    ])
    if (!Number.isFinite(Number(opening ?? 0))) throw new Error('本机初始余额无效')
    setTransactions(nextTransactions); setBudgets(nextBudgets); setSavingsBuckets(nextBuckets); setSavingsMovements(nextMovements)
    setOpeningDisposableBalance(Number(opening ?? 0)); setSavingsAmountsHidden(hidden === 'true'); setBalanceCardBackground(background)
  }, [])

  const retryStartup = useCallback(async () => {
    if (starting.current) return
    starting.current = true
    setInitialLoading(true)
    setStartupError(null)
    try { await reloadAllData() }
    catch (error) { setStartupError(error instanceof Error ? error.message : '无法读取本机数据') }
    finally { starting.current = false; setInitialLoading(false) }
  }, [reloadAllData])

  async function toggleSavingsAmountsHidden() {
    const next = !savingsAmountsHidden
    await setPreference('savings-amounts-hidden', String(next))
    setSavingsAmountsHidden(next)
  }

  async function handleOpeningBalanceChange(value: number) {
    await setPreference('opening-disposable-balance', String(value))
    setOpeningDisposableBalance(value)
  }

  async function handleBalanceCardBackgroundChange(value: string | null) {
    await setPreference('balance-card-background', value)
    setBalanceCardBackground(value)
  }

  async function removeTransaction(id: string) {
    await deleteTransaction(id)
    await reloadTransactions()
  }

  useEffect(() => {
    void retryStartup()
  }, [retryStartup])

  return <AppDataContext.Provider value={{ transactions, budgets, savingsBuckets, savingsMovements, openingDisposableBalance, savingsAmountsHidden, balanceCardBackground, initialLoading, startupError, retryStartup, toggleSavingsAmountsHidden, reloadTransactions, reloadBudgets, reloadSavings, reloadAllData, handleOpeningBalanceChange, handleBalanceCardBackgroundChange, removeTransaction }}>{children}</AppDataContext.Provider>
}

export function useAppData() {
  const value = useContext(AppDataContext)
  if (!value) throw new Error('useAppData must be used inside AppDataProvider')
  return value
}
