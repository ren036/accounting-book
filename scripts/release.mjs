import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { planRelease } from './versions.mjs'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const read = path => readFileSync(path, 'utf8')
const preview = process.argv[2] === '--preview'
const local = process.argv[2] === '--local'
if (process.argv.length !== (preview || local ? 3 : 2)) throw new Error('未知发布参数')
if (git('rev-parse', '--is-shallow-repository') === 'true') throw new Error('请先运行 git fetch --unshallow --tags')
const tag = git('tag', '--merged', 'HEAD', '--sort=-version:refname').split('\n').find(name => /^v\d+\.\d+\.\d+$/.test(name))
const messages = git('log', '--no-merges', '--format=%B', '-z', tag ? tag + '..HEAD' : 'HEAD').split('\0').map(value => value.trim()).filter(Boolean)
const date = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
const next = planRelease(tag, messages, date)

function push(name) {
  if (local) return console.log('已在本地创建 ' + name + '，再次运行 npm run release 可推送。')
  git('push', '--atomic', 'origin', 'HEAD:refs/heads/main', 'refs/tags/' + name)
  console.log('已推送 main 和 ' + name)
}

function release() {
  if (preview) {
    console.log(next?.notes ?? '没有需要发布的变更。')
    if (git('status', '--porcelain')) console.log('预览仅包含已提交的变更。')
    return
  }
  if (git('branch', '--show-current') !== 'main' || git('status', '--porcelain')) throw new Error('请在干净的 main 分支发布。')
  if (!next) {
    // A failed atomic push leaves the verified local release intact for retry.
    if (tag && git('rev-parse', tag + '^{}') === git('rev-parse', 'HEAD') && git('log', '-1', '--format=%s') === 'chore(release): ' + tag) return push(tag)
    console.log('没有需要发布的变更。')
    return
  }
  const name = 'v' + next.version
  const pkg = JSON.parse(read('package.json'))
  const lock = JSON.parse(read('package-lock.json'))
  if (tag && tag !== 'v' + pkg.version) throw new Error('本地版本与标签不一致，请先同步 main 及标签。')
  if (git('tag', '--list', name) || (!local && git('ls-remote', '--tags', 'origin', 'refs/tags/' + name))) throw new Error(name + ' 已存在。')
  const previous = existsSync('CHANGELOG.md') ? read('CHANGELOG.md').replace(/^# 更新日志\s*/, '') : ''
  const files = ['package.json', 'package-lock.json', 'CHANGELOG.md']
  const original = files.map(path => existsSync(path) ? read(path) : null)
  pkg.version = lock.version = lock.packages[''].version = next.version
  for (const [path, data] of [['package.json', pkg], ['package-lock.json', lock]]) {
    writeFileSync(path, JSON.stringify(data, null, 2) + '\n')
  }
  writeFileSync('CHANGELOG.md', '# 更新日志\n\n' + next.notes + '\n' + (previous ? '\n' + previous : ''))
  console.log(next.notes)
  const generated = files.map(read)
  try {
    for (const args of [['test', '--', '--minWorkers=1', '--maxWorkers=3', '--hookTimeout=60000', '--testTimeout=30000'], ['build']]) {
      execFileSync(process.execPath, [process.env.npm_execpath, 'run', ...args], { stdio: 'inherit' })
    }
    if (files.some((path, index) => read(path) !== generated[index])) throw new Error('发布文件在验证期间已被更改。')
  } catch (error) {
    files.forEach((path, index) => {
      if (existsSync(path) && read(path) === generated[index]) {
        if (original[index] === null) unlinkSync(path)
        else writeFileSync(path, original[index])
      }
    })
    throw error
  }
  git('add', '--', ...files)
  git('commit', '-m', 'chore(release): ' + name, '--', ...files)
  git('tag', '-a', name, '-m', next.notes)
  push(name)
}

release()
