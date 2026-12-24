import { useState } from 'react'
import { Button, Group, Modal, Paper, Stack, Text, Title } from '@mantine/core'
import { Info, RefreshCw } from 'lucide-react'
import { updates, useUpdates } from '../../lib/updates'

const updatedAt = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium', timeStyle: 'short', hour12: false,
}).format(new Date(__APP_INFO__.updatedAt))

const messages = {
  idle: '',
  checking: '正在检查更新…',
  current: '当前已是最新版本。',
  ready: '新版本已准备好，点击检查更新可再次查看。',
  updating: '正在切换到新版本…',
  failed: '暂时无法更新，将自动重试。当前版本仍可使用。',
  unavailable: import.meta.env.MODE === 'android' ? '安卓版请通过安装包更新。' : '当前环境不支持自动更新。',
}

export function AboutApp() {
  const [opened, setOpened] = useState(false)
  const { status } = useUpdates()
  return <Paper component="section" aria-labelledby="about-heading" p="md">
    <Group justify="space-between" mb="sm">
      <Title id="about-heading" order={3} size="h5"><Info aria-hidden />关于应用</Title>
      <Text fw={650} size="sm">v{__APP_INFO__.version}</Text>
    </Group>
    <Text size="sm" c="dimmed">构建编号　{__APP_INFO__.build}</Text>
    <Text size="sm" c="dimmed">更新时间　{updatedAt}</Text>
    <Group grow mt="md" gap="xs">
      <Button variant="light" onClick={() => setOpened(true)}>更新日志</Button>
      <Button leftSection={<RefreshCw size={15} aria-hidden />} px="xs" loading={status === 'checking' || status === 'updating'}
        disabled={status === 'unavailable'} onClick={() => void updates.check(true)}>检查更新</Button>
    </Group>
    {messages[status] && <Text mt="xs" size="xs" c="dimmed" role="status">{messages[status]}</Text>}
    <Modal opened={opened} onClose={() => setOpened(false)} title="更新日志" centered>
      <Stack gap="xs">
        {__CHANGELOG__.split(/\r?\n/).filter(line => line && !line.startsWith('# ')).map((line, index) =>
          <Text key={index} size={line.startsWith('## ') ? 'md' : 'sm'} fw={line.startsWith('#') ? 650 : 400}>
            {line.replace(/^#+ /, '').replace(/^- /, '• ')}
          </Text>)}
        {!__CHANGELOG__ && <Text size="sm">暂无正式发布记录。</Text>}
      </Stack>
    </Modal>
  </Paper>
}
