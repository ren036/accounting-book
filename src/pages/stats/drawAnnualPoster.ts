import { formatMoney } from '../../lib/money'
import { changeText, metrics, period, rateText, type AnnualData } from './reportFormat'

export async function drawAnnualPoster(report: AnnualData, comparisonNote: string) {
  const { summary, range, months, changes, ranges } = report
  const categories = report.categories.slice(0, 5)
  const year = range.startDate.slice(0, 4)
  const monthlyTop = 522
  const categoryTop = monthlyTop + 124 + months.length * 38
  const height = categoryTop + 124 + Math.max(1, categories.length) * 54
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = height * 2
  const context = canvas.getContext('2d')
  if (!context) throw new Error('无法绘制长图')
  const ctx = context
  ctx.scale(2, 2)
  const style = getComputedStyle(document.documentElement)
  const color = (name: string) => style.getPropertyValue('--' + name).trim()
  const ink = color('ink')
  const muted = color('muted')
  const accent = color('accent')
  const paper = color('paper')
  const rule = color('rule')

  function box(x: number, y: number, w: number, h: number, fill: string) {
    ctx.fillStyle = fill
    ctx.fillRect(x, y, w, h)
  }

  // Measure the actual system font. Only category labels may be shortened.
  function text(value: string, x: number, y: number, width: number, size = 18,
    fill = ink, bold = false, right = false, truncate = false) {
    const font = (px: number) => `${bold ? 700 : 400} ${px}px Arial, "PingFang SC", "Microsoft YaHei", sans-serif`
    ctx.font = font(size)
    const measured = ctx.measureText(value).width
    if (measured > width) {
      if (truncate) {
        let label = ''
        for (const letter of value) {
          if (ctx.measureText(label + letter + '…').width > width) break
          label += letter
        }
        value = label + '…'
      } else ctx.font = font(Math.max(13, size * width / measured))
    }
    ctx.textAlign = right ? 'right' : 'left'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = fill
    ctx.fillText(value, x, y, width)
  }

  box(0, 0, 540, height, color('canvas'))
  box(16, 16, 508, height - 65, paper)
  box(16, 16, 508, 244, color('cover'))
  box(16, 16, 7, 244, color('binding'))
  // A little sunrise in the same colours as the notebook cover.
  ctx.fillStyle = color('sun')
  ctx.beginPath()
  ctx.arc(455, 74, 31, 0, Math.PI * 2)
  ctx.fill()
  for (const [i, shade] of ['haze', 'hills', 'slope'].entries()) {
    ctx.beginPath()
    ctx.moveTo(318 + i * 44, 138)
    ctx.bezierCurveTo(398, 58 + i * 26, 450, 154 - i * 13, 524, 53 + i * 27)
    ctx.lineTo(524, 138)
    ctx.fillStyle = color(shade)
    ctx.fill()
  }
  text(year + ' 年度账本', 40, 54, 300, 33, accent, true)
  text(period(range.startDate, range.endDate), 40, 89, 300, 17, muted)
  text('实际结余（元）', 40, 132, 200, 17, muted)
  text(formatMoney(summary.actualBalance), 38, 170, 458, 44, ink, true)
  for (const [i, metric] of (['income', 'totalExpense'] as const).entries()) {
    const x = 40 + i * 238
    text(metrics[metric], x, 210, 210, 16, muted)
    text(formatMoney(summary[metric]), x, 236, 220, 23, ink, true)
  }

  function heading(title: string, y: number, caption: string) {
    text(title, 40, y, 170, 23, accent, true)
    text(caption, 500, y, 290, 15, muted, false, true)
  }

  function row(cells: string[], y: number, header = false) {
    const size = header ? 16 : 18
    const fill = header ? muted : ink
    text(cells[0], 40, y, 78, size, fill)
    for (let i = 1; i <= 3; i++) {
      text(cells[i], 122 + 126 * i, y, 119, size, fill, !header, true)
    }
    box(40, y + 18, 460, 1, rule)
  }

  heading('年度同比', 298, '两年均截至 ' + ranges.current.endDate.slice(5))
  row(['项目', '上年', '本年', '变化'], 340, true)
  changes.forEach(({ metric, prior, current, change }, i) => {
    row([metrics[metric], prior === null ? '—' : formatMoney(prior), formatMoney(current), changeText(change)], 381 + i * 41)
  })
  heading('逐月收支', monthlyTop, comparisonNote)
  row(['月份', '全部支出', '环比差额', '储蓄率'], monthlyTop + 42, true)
  months.forEach(({ label, totalExpense, change, rate }, i) => {
    row([label, formatMoney(totalExpense), changeText(change), rateText(rate)], monthlyTop + 80 + i * 38)
  })
  text('储蓄率 = 实际结余 ÷ 收入，收入为零时显示「—」。', 40, categoryTop - 48, 460, 15, muted)

  heading('主要支出分类', categoryTop, '按支出金额排序')
  if (!categories.length) text('暂无支出', 40, categoryTop + 50, 460, 18, muted)
  categories.forEach(({ category, amount }, i) => {
    const y = categoryTop + 46 + i * 54
    text(category, 40, y, 275, 18, ink, false, false, true)
    text(formatMoney(amount), 500, y, 175, 19, ink, true, true)
    box(40, y + 17, 460, 5, color('wash'))
    box(40, y + 17, 460 * amount / summary.totalExpense, 5, accent)
  })
  text('记账本', 24, height - 24, 100, 16, accent, true)
  text('单位为元 · 专项存取不计入收支', 516, height - 24, 350, 15, muted, false, true)

  return new Promise<File>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) return reject(new Error('无法生成图片'))
      resolve(new File([blob], `记账本-${year}年度报告.png`, { type: 'image/png' }))
    }, 'image/png')
  })
}
