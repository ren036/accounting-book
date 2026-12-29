import { useState } from 'react'
import { Button } from '@mantine/core'
import { Check } from 'lucide-react'
import { LedgerLandscape } from '../../components/LedgerLandscape'

const palettes = [
  ['coffee', '奶咖复古'],
  ['caramel', '焦糖橘'],
  ['mist', '雾霾蓝'],
  ['mauve', '莫兰迪紫'],
  ['graphite', '极简墨黑'],
] as const

const festivals = [
  ['spring', '春节 · 朱砂'],
  ['moon', '中秋 · 桂月'],
] as const

type Regular = typeof palettes[number][0]
type Palette = Regular | typeof festivals[number][0]

export function PalettePicker() {
  const root = document.documentElement.dataset
  const regular = palettes.find(([id]) => id === (root.regularPalette ?? root.palette)) ?? palettes[0]
  const [current, setCurrent] = useState<Palette>(() =>
    festivals.find(([id]) => id === root.palette)?.[0] ?? regular[0])
  const [saveFailed, setSaveFailed] = useState(false)

  function choose(id: Palette) {
    const holiday = id === 'spring' || id === 'moon'
    root.regularPalette = holiday ? regular[0] : id
    root.palette = id
    setCurrent(id)
    try {
      if (holiday) localStorage.setItem('accounting-book-festival', id)
      else {
        localStorage.setItem('accounting-book-palette', id)
        localStorage.removeItem('accounting-book-festival')
      }
      setSaveFailed(false)
    } catch {
      setSaveFailed(true)
    }
  }

  function options(items: typeof palettes | typeof festivals) {
    return (
      <div className="palette-options">
        {items.map(([id, name]) => (
          <label key={id}>
            <input type="radio" name="palette" value={id} checked={current === id} onChange={() => choose(id)} />
            <span className="palette-cover" data-palette={id} aria-hidden="true">
              <LedgerLandscape />
              {current === id && <Check className="palette-check" size={15} strokeWidth={3} />}
            </span>
            {name}
          </label>
        ))}
      </div>
    )
  }

  return (
    <fieldset className="palette-picker">
      <legend>账本配色</legend>
      {options(palettes)}
      <div className="festival-picker">
        <div>节日限定
          {current !== regular[0] && <Button variant="subtle" size="compact-xs" onClick={() => choose(regular[0])}>
            恢复常用配色 · {regular[1]}
          </Button>}
        </div>
        {options(festivals)}
      </div>
      {saveFailed && <small role="status">当前浏览器无法保存配色，刷新后将恢复原设置。</small>}
    </fieldset>
  )
}
