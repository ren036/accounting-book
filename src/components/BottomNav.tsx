import { ChartPie, Plus, House, WalletCards, Settings, type LucideIcon } from 'lucide-react'

export type PageKey = 'dashboard' | 'entry' | 'budget' | 'stats' | 'settings'

type BottomNavProps = {
  currentPage: PageKey
  onChange: (page: PageKey) => void
}

const items: Array<{ key: PageKey; label: string; icon: LucideIcon }> = [
  { key: 'dashboard', label: '首页', icon: House },
  { key: 'budget', label: '资金', icon: WalletCards },
  { key: 'entry', label: '记账', icon: Plus },
  { key: 'stats', label: '统计', icon: ChartPie },
  { key: 'settings', label: '设置', icon: Settings },
]

export function BottomNav({ currentPage, onChange }: BottomNavProps) {
  return (
    <nav className="journal journal-nav" aria-label="底部导航">
      <div>
        {items.map(({ key, label, icon: Icon }) => (
          <button type="button" key={key} data-page={key} aria-current={currentPage === key ? 'page' : undefined} onClick={() => onChange(key)}>
            <span><Icon size={key === 'entry' ? 27 : 22} strokeWidth={currentPage === key ? 2.3 : 1.85} aria-hidden /></span>
            <p>{label}</p>
          </button>
        ))}
      </div>
    </nav>
  )
}
