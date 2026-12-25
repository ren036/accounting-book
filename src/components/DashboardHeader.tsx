import { useEffect, useState, type CSSProperties, type RefObject } from 'react'
import { ActionIcon, Button, Group, Modal, SimpleGrid, Text } from '@mantine/core'
import { BookMarked, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Search } from 'lucide-react'

type DashboardHeaderProps = {
  month: string
  currentMonth: string
  balanceText: string
  coverRef: RefObject<HTMLDivElement | null>
  onChangeMonth: (month: string) => void
  onOpenSearch: () => void
}

export function DashboardHeader({ month, currentMonth, balanceText, coverRef, onChangeMonth, onOpenSearch }: DashboardHeaderProps) {
  const [compact, setCompact] = useState(false)
  const [pickerYear, setPickerYear] = useState<number | null>(null)
  const year = pickerYear ?? Number(month.slice(0, 4))
  const monthLabel = `${month.slice(0, 4)}年${Number(month.slice(5))}月`

  // The header stays the same height so collapsing never changes the scroll range.
  useEffect(() => {
    const cover = coverRef.current
    if (!cover || !window.IntersectionObserver) return
    const observer = new IntersectionObserver(([entry]) => {
      setCompact(entry.intersectionRatio < 0.25)
    }, { threshold: 0.25 })
    observer.observe(cover)
    return () => observer.disconnect()
  }, [coverRef])

  function selectMonth(value: string) {
    setPickerYear(null)
    if (value !== month) onChangeMonth(value)
  }

  return (
    <header className="journal-header dashboard-header">
      {compact ? (
        <button type="button" className="compact-balance" aria-label={`当前可支配余额 ${balanceText}，返回顶部`}
          onClick={() => coverRef.current?.scrollIntoView({ block: 'start' })}>
          <span>余额</span><b style={{ '--digits': balanceText.length + 1 } as CSSProperties}>¥{balanceText}</b>
        </button>
      ) : <h1><BookMarked size={24} strokeWidth={1.8} />我的账本</h1>}
      <button type="button" className="dashboard-month" aria-label={`切换月份，${monthLabel}`} aria-haspopup="dialog"
        onClick={() => setPickerYear(year)}>
        <CalendarDays size={16} /><time dateTime={month}>{monthLabel}</time><ChevronDown size={14} />
      </button>
      <button type="button" className="dashboard-search" aria-label="搜索" onClick={onOpenSearch}><Search size={20} /></button>
      <Modal opened={pickerYear !== null} onClose={() => setPickerYear(null)} title="选择月份" centered size="xs" closeButtonProps={{ 'aria-label': '关闭' }}>
        <Group justify="space-between" mb="sm">
          <ActionIcon variant="subtle" aria-label="上一年" size="lg" disabled={year <= 1} onClick={() => setPickerYear(year - 1)}><ChevronLeft size={20} /></ActionIcon>
          <Text fw={700}>{year}年</Text>
          <ActionIcon variant="subtle" aria-label="下一年" size="lg" disabled={year >= Number(currentMonth.slice(0, 4))} onClick={() => setPickerYear(year + 1)}><ChevronRight size={20} /></ActionIcon>
        </Group>
        <SimpleGrid cols={3} spacing="xs">
          {Array.from({ length: 12 }, (_, index) => {
            const value = `${String(year).padStart(4, '0')}-${String(index + 1).padStart(2, '0')}`
            return <Button key={value} variant={value === month ? 'filled' : 'light'} aria-pressed={value === month}
              disabled={value > currentMonth} onClick={() => selectMonth(value)}>{index + 1}月</Button>
          })}
        </SimpleGrid>
        <Button fullWidth variant="subtle" mt="sm" onClick={() => selectMonth(currentMonth)}>回到本月</Button>
      </Modal>
    </header>
  )
}
