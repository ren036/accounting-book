import {
  BookOpen, BriefcaseBusiness, Bus, CircleEllipsis, Gamepad2, Gift, HandCoins,
  HeartPulse, House, Landmark, type LucideIcon, MessageSquareMore, Plane, Send,
  ShoppingBag, TrendingUp, Utensils, WalletCards,
} from 'lucide-react'

type CategoryVisual = { icon: LucideIcon; color: string; background: string }
type CategoryEmojiProps = { category: string; size?: number; color?: string }

const fallback: CategoryVisual = { icon: CircleEllipsis, color: '#867d6d', background: '#eee9dc' }

const visuals: Record<string, CategoryVisual> = {
  餐饮: { icon: Utensils, color: '#b77145', background: '#f5e5d3' },
  购物: { icon: ShoppingBag, color: '#92819b', background: '#ede7ef' },
  娱乐: { icon: Gamepad2, color: '#bb797b', background: '#f5e1df' },
  通讯: { icon: MessageSquareMore, color: '#689395', background: '#dbeae8' },
  住房: { icon: House, color: '#67805a', background: '#e4ebdb' },
  交通: { icon: Bus, color: '#617f9a', background: '#e1e9ef' },
  医疗: { icon: HeartPulse, color: '#b35646', background: '#f5e3d6' },
  学习: { icon: BookOpen, color: '#7978a1', background: '#e8e6f0' },
  转账: { icon: Send, color: '#558877', background: '#e1ece5' },
  旅行: { icon: Plane, color: '#537b86', background: '#dfeaec' },
  人情: { icon: HandCoins, color: '#b38a42', background: '#f6ecd2' },
  借出: { icon: WalletCards, color: '#9d6260', background: '#f1e0df' },
  工资: { icon: BriefcaseBusiness, color: '#67805a', background: '#e4ebdb' },
  奖金: { icon: Gift, color: '#b77145', background: '#f5e5d3' },
  兼职: { icon: WalletCards, color: '#617f9a', background: '#e1e9ef' },
  红包: { icon: Gift, color: '#b35646', background: '#f5e3d6' },
  利息: { icon: Landmark, color: '#92819b', background: '#ede7ef' },
  投资: { icon: TrendingUp, color: '#558877', background: '#e1ece5' },
  其他: fallback,
}

export function getCategoryVisual(category: string): CategoryVisual {
  return Object.hasOwn(visuals, category) ? visuals[category] : fallback
}

/**
 * 分类图标的底色。亮色模式用手调的极浅同色底；
 * 深色模式下这些浅色底会变成刺眼的小亮块，改用主色的半透明版（叠在深色卡片上就是暗色底）。
 */
export function getCategoryTileBackground(visual: CategoryVisual, colorScheme: 'light' | 'dark'): string {
  return colorScheme === 'dark' ? `${visual.color}38` : visual.background
}

export function CategoryEmoji({ category, size = 21, color }: CategoryEmojiProps) {
  const visual = getCategoryVisual(category)
  const Icon = visual.icon
  return <Icon aria-hidden="true" color={color ?? visual.color} size={size} strokeWidth={2} />
}
