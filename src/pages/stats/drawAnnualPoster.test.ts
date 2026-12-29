// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { annualReport } from '../../domain/insights'
import type { Transaction } from '../../domain/transaction'
import { drawAnnualPoster } from './drawAnnualPoster'

afterEach(() => { vi.restoreAllMocks() })

function mockCanvas(blob: Blob | null) {
  const labels: string[] = []
  const drawing = {
    fillText: (text: string) => labels.push(text),
    measureText: (text: string) => ({ width: text.length * 18 }),
    scale() {}, fillRect() {}, beginPath() {}, arc() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {}, fill() {},
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(drawing as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(blob))
  return labels
}

it('prints the annual totals, aligned leap-year comparison and monthly rates without including notes', async () => {
  const labels = mockCanvas(new Blob(['png']))
  const expense: Transaction = {
    id: 'a', occurredAt: '2024-02-29', category: '超长支出类别'.repeat(8), type: 'expense',
    amount: 1234567890.12, note: '不应输出的备注', includeInBudget: false,
  }
  const report = annualReport([
    expense,
    { ...expense, id: 'b', occurredAt: '2024-01-10', amount: 100, type: 'income', category: '工资' },
    { ...expense, id: 'c', occurredAt: '2023-02-28', amount: 25 },
  ], '2024', '2024-02-29')
  const file = await drawAnnualPoster(report, '按同期比较')
  expect(file.name).toBe('记账本-2024年度报告.png')
  expect(file.type).toBe('image/png')
  expect(labels).toEqual(expect.arrayContaining([
    '2024年1月1日至2月29日', '-1234567790.12', '两年均截至 02-28', '−25.00',
    '1234567890.12', '100.0%', '—', '暂无对比', expect.stringMatching(/^超长.*…$/),
  ]))
  expect(labels).not.toContain(expense.note)
})

it('reports PNG encoding failure without exporting a broken file', async () => {
  mockCanvas(null)
  await expect(drawAnnualPoster(annualReport([], '2026', '2026-03-12'), '')).rejects.toThrow('无法生成图片')
})
