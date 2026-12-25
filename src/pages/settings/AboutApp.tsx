import { useState } from 'react'
import { Button, Group, Modal, Paper, Progress, Stack, Text, Title } from '@mantine/core'
import { Info, RefreshCw } from 'lucide-react'
import { updates, useUpdates } from '../../lib/updates'
import { buildInfo, changelog } from '../../lib/releaseInfo'

const updatedAt = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium', timeStyle: 'short', hour12: false,
}).format(new Date(buildInfo.updatedAt))

const messages = {
  idle: '',
  checking: '正在检查更新…',
  slow: '网络响应较慢，正在后台检查。可以继续记账。',
  current: '当前已是最新版本。',
  ready: '新版本已准备好，点击检查更新可再次查看。',
  updating: '正在切换到新版本…',
  failed: '暂时无法更新，将自动重试。当前版本仍可使用。',
  unavailable: import.meta.env.MODE === 'android' ? '安卓版请通过安装包更新。' : '当前环境不支持自动更新。',
}

export function AboutApp() {
  const [opened, setOpened] = useState(false)
  const { status, available, progress } = useUpdates()
  const preparing = status === 'found' || status === 'downloading'
  const percent = progress && Math.floor(progress.completed * 100 / progress.total)
  const detail = progress ? ` · ${percent}%（${progress.completed}/${progress.total} 个文件已就绪）` : '…'
  const message = status === 'found' ? `发现新版本 v${available?.version}，正在准备下载…`
    : status === 'downloading' && progress?.retrying ? `正在重试剩余文件${detail}`
    : status === 'downloading' ? `正在下载 v${available?.version}${detail}`
    : status === 'failed' && available ? `v${available.version} 下载中断${progress ? detail : ''}，将在后台重试。`
    : messages[status]
  return <Paper component="section" aria-labelledby="about-heading" p="md">
    <Group justify="space-between" mb="sm">
      <Title id="about-heading" order={3} size="h5"><Info aria-hidden />关于应用</Title>
      <Text fw={650} size="sm">v{buildInfo.version}</Text>
    </Group>
    <Text size="sm" c="dimmed">构建编号　{buildInfo.build}</Text>
    <Text size="sm" c="dimmed">更新时间　{updatedAt}</Text>
    <Group grow mt="md" gap="xs">
      <Button variant="light" onClick={() => setOpened(true)}>更新日志</Button>
      <Button leftSection={<RefreshCw size={15} aria-hidden />} px="xs" loading={status === 'checking' || status === 'updating'}
        disabled={status === 'unavailable' || status === 'slow' || preparing} onClick={() => void updates.check(true)}>
        {preparing ? '后台下载中' : status === 'slow' ? '后台检查中' : '检查更新'}
      </Button>
    </Group>
    {message && <Text mt="xs" size="xs" c="dimmed" role="status">{message}</Text>}
    {percent !== undefined && <Progress mt="xs" size="sm" value={percent} aria-label="更新文件准备进度" />}
    <Modal opened={opened} onClose={() => setOpened(false)} title="更新日志" centered>
      <Stack gap="xs">
        {changelog.split(/\r?\n/).filter(line => line && !line.startsWith('# ')).map((line, index) =>
          <Text key={index} size={line.startsWith('## ') ? 'md' : 'sm'} fw={line.startsWith('#') ? 650 : 400}>
            {line.replace(/^#+ /, '').replace(/^- /, '• ')}
          </Text>)}
        {!changelog && <Text size="sm">暂无正式发布记录。</Text>}
      </Stack>
    </Modal>
  </Paper>
}
