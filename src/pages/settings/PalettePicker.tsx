import { useState } from 'react'
import { Check } from 'lucide-react'
import { LedgerLandscape } from '../../components/LedgerLandscape'
import { syncThemeColor } from '../../theme'

const palettes = [
  ['coffee', '奶咖复古'],
  ['caramel', '焦糖橘'],
  ['mist', '雾霾蓝'],
  ['mauve', '莫兰迪紫'],
  ['graphite', '极简墨黑'],
] as const

type Palette = typeof palettes[number][0]

export function PalettePicker() {
  const [current, setCurrent] = useState<Palette>(() =>
    palettes.find(([id]) => id === document.documentElement.dataset.palette)?.[0] ?? 'coffee'
  )
  const [saveFailed, setSaveFailed] = useState(false)

  function choose(id: Palette) {
    document.documentElement.dataset.palette = id
    setCurrent(id)
    syncThemeColor()
    try {
      localStorage.setItem('accounting-book-palette', id)
      setSaveFailed(false)
    } catch {
      setSaveFailed(true)
    }
  }

  return (
    <fieldset className="palette-picker">
      <legend>账本配色</legend>
      <div className="palette-options">
        {palettes.map(([id, name]) => (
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
      {saveFailed && <small role="status">当前浏览器无法保存配色，刷新后将恢复原设置。</small>}
    </fieldset>
  )
}
