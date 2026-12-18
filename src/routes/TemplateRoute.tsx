import { lazy } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAppData } from '../context/AppDataContext'
import { useLedgerNavigation } from '../hooks/useLedgerNavigation'

const BillTemplatesPage = lazy(async () => ({ default: (await import('../pages/BillTemplatesPage')).BillTemplatesPage }))

export function TemplateRoute() {
  const { billTemplates, mutateLedger } = useAppData()
  const { back, open, section } = useLedgerNavigation()
  const [search] = useSearchParams()
  const date = search.get('date')

  return <BillTemplatesPage templates={billTemplates} mutateLedger={mutateLedger} onBack={() => back(section === 'entry' ? '/entry' : '/')} onUse={(id, due) => {
    const params = new URLSearchParams({ template: id })
    if (due) params.set('due', due)
    else if (date) params.set('date', date)
    open(`/entry?${params}`)
  }} />
}
