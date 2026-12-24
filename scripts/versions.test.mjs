import { describe, it, expect } from 'vitest'
import { planRelease } from './versions.mjs'

describe('正式发布', () => {
  it('从首个标签开始，忽略日常维护提交', () => {
    expect(planRelease(null, ['新增功能'], '2026-12-24').version).toBe('1.0.0')
    expect(planRelease('v1.0.0', ['chore(release): v1.0.0', 'docs: 更新说明', 'test: 补充测试'])).toBeNull()
  })
  it.each([
    [['修复手机导航', '优化性能', '修复新增账单按钮', 'perf(ui): 加快加载'], '1.2.4'],
    [['fix: 修复新增账单', 'refactor: 优化布局'], '1.2.4'],
    [['新增预算', 'fix: 修复导航'], '1.3.0'],
    [['feat(settings): 增加检查更新'], '1.3.0'],
    [['feat!: 调整接口', '新增预算'], '2.0.0'],
    [['fix: 调整接口\n\nBREAKING CHANGE: 移除旧接口'], '2.0.0'],
    [['重大不兼容改动：更换接口'], '2.0.0'],
  ])('%j', (messages, version) => {
    const next = planRelease('v1.2.3', messages, '2026-12-24')
    expect(next.version).toBe(version)
    expect(next.notes).toContain('## v' + version + ' · 2026-12-24')
  })
})
