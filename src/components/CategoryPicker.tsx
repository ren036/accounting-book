import { CategoryEmoji } from './CategoryEmoji'

type CategoryPickerProps = { categories: string[]; value: string; onChange: (value: string) => void; disabled?: boolean }

export function CategoryPicker({ categories, value, onChange, disabled }: CategoryPickerProps) {
  return (
    <div className="entry-categories" role="radiogroup" aria-label="账单分类">
      {categories.map((category) => (
        <button
          disabled={disabled}
          type="button"
          role="radio"
          aria-checked={category === value}
          key={category}
          onClick={() => onChange(category)}
        >
          <span><CategoryEmoji category={category} color="currentColor" size={20} /></span>
          {category}
        </button>
      ))}
    </div>
  )
}
