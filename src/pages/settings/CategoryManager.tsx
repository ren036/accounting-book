import { useState } from 'react'
import { ActionIcon, Button, Drawer, Group, Modal, Paper, SegmentedControl, Stack, Text, TextInput } from '@mantine/core'
import { ArrowDown, ArrowUp, ChevronRight, Eye, EyeOff, Pencil, Plus, Tags } from 'lucide-react'
import { CategoryEmoji } from '../../components/CategoryEmoji'
import { useCategories } from '../../context/CategoryContext'
import type { LedgerMutation } from '../../context/AppDataContext'
import type { CategoryChange } from '../../domain/categories'
import type { TransactionType } from '../../domain/transaction'
import { useAsyncAction } from '../../hooks/useAsyncAction'
import { updateCategory } from '../../lib/db'

type Props = { mutateLedger: LedgerMutation; onChange: () => Promise<void> }

export function CategoryManager({ mutateLedger, onChange }: Props) {
  const { config } = useCategories()
  const [open, setOpen] = useState(false)
  const [type, setType] = useState<TransactionType>('expense')
  const [editor, setEditor] = useState<{ original?: string; name: string } | null>(null)
  const { busy, run } = useAsyncAction()
  const items = config[type]
  const name = editor?.name.trim() ?? ''
  const duplicate = name !== editor?.original && items.some(item => item.name === name)
  const visibleCount = items.filter(item => !item.hidden).length

  function save(change: CategoryChange) {
    void run(async () => {
      await mutateLedger(() => updateCategory(type, change), () => setEditor(null))
      await onChange()
    })
  }

  return <>
    <Paper component="button" type="button" aria-label="分类管理" p="md" c="inherit" onClick={() => setOpen(true)}>
      <Group gap="sm" wrap="nowrap">
        <Text component="span" className="section-heading" fw={650}><Tags size={18} aria-hidden />分类管理</Text>
        <Text component="span" ml="auto" size="sm" c="dimmed">支出 {config.expense.length} · 收入 {config.income.length}</Text>
        <ChevronRight size={16} aria-hidden />
      </Group>
    </Paper>
    <Drawer opened={open} size="85%" title="分类管理" onClose={() => { if (!busy && !editor) setOpen(false) }}>
      <Stack gap="sm" pb="xl">
        <Group justify="space-between" wrap="nowrap">
          <SegmentedControl aria-label="分类类型" value={type} disabled={busy}
            onChange={value => setType(value as TransactionType)}
            data={[{ value: 'expense', label: '支出' }, { value: 'income', label: '收入' }]} />
          <Button disabled={busy} size="sm" leftSection={<Plus size={16} />} onClick={() => setEditor({ name: '' })}>新增分类</Button>
        </Group>
        <Text size="xs" c="dimmed">首个可见分类为记账默认项。隐藏后仍可查到历史账单。</Text>
        {items.map(({ name, hidden }, index) => (
          <Group key={name} gap={4} wrap="nowrap">
            <Group gap="xs" flex={1} miw={0} wrap="nowrap" opacity={hidden ? 0.55 : 1}>
              <CategoryEmoji category={name} size={18} />
              <Text size="sm" style={{ overflowWrap: 'anywhere' }}>{name}{hidden && '（隐藏）'}</Text>
            </Group>
            <ActionIcon variant="subtle" size="lg" disabled={busy || !index} aria-label={`上移${name}`}
              onClick={() => save({ action: 'move', name, direction: -1 })}><ArrowUp size={17} /></ActionIcon>
            <ActionIcon variant="subtle" size="lg" disabled={busy || index === items.length - 1} aria-label={`下移${name}`}
              onClick={() => save({ action: 'move', name, direction: 1 })}><ArrowDown size={17} /></ActionIcon>
            <ActionIcon variant="subtle" size="lg" disabled={busy} aria-label={`重命名${name}`}
              onClick={() => setEditor({ original: name, name })}><Pencil size={16} /></ActionIcon>
            <ActionIcon variant="subtle" size="lg" disabled={busy || (!hidden && visibleCount === 1)}
              aria-label={`${hidden ? '显示' : '隐藏'}${name}`} onClick={() => save({ action: 'toggle', name })}>
              {hidden ? <EyeOff size={18} /> : <Eye size={18} />}
            </ActionIcon>
          </Group>
        ))}
      </Stack>
    </Drawer>
    <Modal centered opened={!!editor} title={editor?.original ? '重命名分类' : '新增分类'} onClose={() => { if (!busy) setEditor(null) }}>
      {editor && <form onSubmit={event => {
        event.preventDefault()
        if (!name || name === editor.original || duplicate) return
        save(editor.original ? { action: 'rename', name: editor.original, next: name } : { action: 'add', name })
      }}>
        <TextInput label="分类名称" data-autofocus value={editor.name} disabled={busy} error={duplicate && '该分类已存在'}
          onChange={event => setEditor({ ...editor, name: event.currentTarget.value })} />
        {editor.original && <Text size="xs" c="dimmed" mt="sm">将同步修改历史账单、模板{type === 'expense' && '和分类预算'}。</Text>}
        <Button fullWidth mt="md" type="submit" loading={busy} disabled={duplicate || !name || name === editor.original}>保存分类</Button>
      </form>}
    </Modal>
  </>
}
