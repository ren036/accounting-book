import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Button, Group, Paper, Text } from '@mantine/core'
import { canReload, isUpdatePage, updates, useUpdates } from '../lib/updates'

export function PwaUpdatePrompt() {
  const { status, ready, showPrompt } = useUpdates()
  const { pathname } = useLocation()
  const [blocked, setBlocked] = useState(false)
  useEffect(updates.start, [])
  useEffect(() => setBlocked(false), [pathname, ready?.build, showPrompt])
  if (!ready || !showPrompt || !isUpdatePage(pathname)) return null

  return (
    <Paper role="status" shadow="lg" radius="lg" p="md" withBorder pos="fixed" style={{
      bottom: 'calc(env(safe-area-inset-bottom, 0px) + 92px)',
      left: '50%', zIndex: 150, width: 'min(420px, calc(100% - 24px))', transform: 'translateX(-50%)',
    }}>
      <Text fw={650} size="sm">记账本 v{ready.version} 已准备好</Text>
      <Text mt={4} size="xs" c="dimmed">{blocked ? '请先完成当前操作或清除已选文件。' : '更新将重新载入页面，本机账本会保留。'}</Text>
      <Group mt="sm" gap="xs" justify="flex-end">
        <Button size="xs" variant="subtle" disabled={status === 'updating'} onClick={updates.later}>稍后更新</Button>
        <Button size="xs" loading={status === 'updating'} onClick={() => {
          if (!canReload()) setBlocked(true)
          else void updates.apply()
        }}>立即更新</Button>
      </Group>
    </Paper>
  )
}
