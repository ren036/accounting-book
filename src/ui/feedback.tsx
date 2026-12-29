import { Button, Group, Text } from '@mantine/core'
import { modals } from '@mantine/modals'
import { notifications } from '@mantine/notifications'

export function showMessage(message: string, autoClose = 4000) {
  notifications.show({ message, color: 'ink', withCloseButton: false, autoClose })
}

export function transactionSaved(message: string, autoClose?: number) {
  showMessage(message, autoClose)
  try {
    navigator.vibrate?.(12)
  } catch {
    // Unsupported or restricted haptics must never interrupt a committed save.
  }
}

export function showUndo(message: string, expiresAt: number, undo: () => Promise<void>) {
  let pending = true
  function dismiss() {
    pending = false
    notifications.hide(id)
  }
  async function restore() {
    if (!pending) return
    dismiss()
    if (Date.now() >= expiresAt) return
    try {
      await undo()
      showMessage('已恢复账单')
    } catch (error) {
      showMessage(error instanceof Error ? error.message : '无法撤销删除')
    }
  }
  const id = notifications.show({
    position: 'bottom-center', autoClose: false, withCloseButton: false, color: 'ink',
    message: <Group gap="xs" wrap="nowrap">
      <Text size="sm" truncate flex={1}>{message}</Text>
      <Button size="compact-sm" variant="light" onClick={() => void restore()}>撤销</Button>
    </Group>,
  })
  // Mantine pauses its own countdown on hover. The undo window is absolute.
  window.setTimeout(() => { if (pending) dismiss() }, Math.max(0, expiresAt - Date.now()))
}

export function confirmAction({
  message,
  confirmLabel = '确定',
  cancelLabel = '取消',
  destructive = false,
}: {
  message: string
  confirmLabel?: string
  cancelLabel?: string
  destructive?: boolean
}) {
  return new Promise<boolean>((resolve) => {
    let settled = false
    const settle = (value: boolean) => {
      if (settled) return
      settled = true
      resolve(value)
    }

    modals.openConfirmModal({
      title: '请确认',
      children: <Text size="sm">{message}</Text>,
      labels: { confirm: confirmLabel, cancel: cancelLabel },
      confirmProps: { color: destructive ? 'red' : 'ink' },
      centered: true,
      radius: 'lg',
      onConfirm: () => settle(true),
      onCancel: () => settle(false),
      onClose: () => settle(false),
    })
  })
}
