const levels = ['patch', 'minor', 'major']
const labels = { major: '不兼容变更', minor: '新增功能', patch: '修复与优化' }

export function classify(message) {
  const [subject] = message.split('\n')
  if (/^\w+(?:\([^)]+\))?![:：]|^BREAKING[ -]CHANGE:|^(?:重大不兼容|不兼容变更|破坏性(?:改动|变更|更新))/im.test(message)) return 'major'
  if (/^(feat|feature)(?:\([^)]+\))?[:：]/i.test(subject)) return 'minor'
  if (/^(fix|perf|refactor|style|revert)(?:\([^)]+\))?[:：]|^(修复|修正|优化)/i.test(subject)) return 'patch'
  if (/^(docs|test|chore|build|ci)(?:\([^)]+\))?[:：]/i.test(subject)) return null
  return /新增|增加|添加|引入|新功能|^支持/.test(subject) ? 'minor' : 'patch'
}

export function planRelease(tag, messages, date) {
  const groups = { major: [], minor: [], patch: [] }
  for (const message of messages) {
    const level = classify(message)
    if (!level) continue
    // Summarize the pre-tag history instead of listing every historical UI tweak.
    if (!tag && !/^\w+(?:\([^)]+\))?!?[:：]/.test(message)) continue
    const subject = message.split('\n')[0].replace(/^[a-z]+(?:\([^)]+\))?!?[:：]\s*/i, '')
    if (!groups[level].includes(subject)) groups[level].push(subject)
  }
  const level = levels.findLast(key => groups[key].length)
  if (tag && !level) return null
  let version = '1.0.0'
  if (tag) {
    const [major, minor, patch] = tag.slice(1).split('.').map(Number)
    version = (level === 'major' ? [major + 1, 0, 0] : level === 'minor' ? [major, minor + 1, 0] : [major, minor, patch + 1]).join('.')
  } else {
    groups.minor.push('支持离线记账、账单搜索、预算与储蓄管理、收支统计及本地备份。')
  }
  const sections = ['## v' + version + ' · ' + date]
  for (const key of ['major', 'minor', 'patch']) {
    if (groups[key].length) sections.push('### ' + labels[key] + '\n\n' + groups[key].map(line => '- ' + line).join('\n'))
  }
  return { version, notes: sections.join('\n\n') }
}
