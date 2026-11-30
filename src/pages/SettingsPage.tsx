import { useCallback, useEffect, useState } from 'react'
import { Alert, Box, Button, Divider, FileInput, Group, Modal, Paper, Progress, SegmentedControl, Stack, Text, Title, useMantineColorScheme } from '@mantine/core'
import { HardDrive, Moon, Sun } from 'lucide-react'
import { serializeBackup, type BackupData } from '../lib/backup'
import { createBackupFileName } from '../lib/backupFileName'
import { parseImportFile } from '../lib/importBackup'
import {
  clearAllData,
  getBackupStatus, importBackupData, loadBackupSnapshot, recordBackupExport, type ImportMode,
} from '../lib/db'
import { saveBackupFile, usesAndroidBackupPicker } from '../lib/saveBackupFile'
import { getStorageMode } from '../lib/storageMode'
import { formatStorageSize, getLocalStorageInfo, type LocalStorageInfo } from '../lib/localStorageInfo'
import { confirmAction } from '../ui/feedback'
import { useAsyncAction } from '../hooks/useAsyncAction'
import { usePageState } from '../context/PageStateContext'

const versionUpdatedAt = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
}).format(new Date(__APP_BUILD_TIME__))

type SettingsPageProps = {
  onChanged: () => Promise<void>
  onOpenTransactions: () => void
  onOpenSavings: () => void
}

export function SettingsPage({ onChanged, onOpenTransactions, onOpenSavings }: SettingsPageProps) {
  const { colorScheme, setColorScheme } = useMantineColorScheme()
  const [message, setMessage] = usePageState('settings-message', '')
  const [selectedImportFile, setSelectedImportFile] = useState<File | null>(null)
  const { busy, run } = useAsyncAction()
  const [preview, setPreview] = useState<BackupData | null>(null)
  const [importLinks, setImportLinks] = usePageState<{ transactions: boolean; savings: boolean } | null>('settings-import-links', null)
  const [importMode, setImportMode] = useState<ImportMode>('merge')
  const [backupStatus, setBackupStatus] = useState<Awaited<ReturnType<typeof getBackupStatus>> | null>(null)
  const [localStorageInfo, setLocalStorageInfo] = useState<LocalStorageInfo | null | undefined>(undefined)
  const storageMode = getStorageMode()

  const refreshLocalStorageInfo = useCallback(async () => {
    try {
      setLocalStorageInfo(await getLocalStorageInfo())
    } catch {
      setLocalStorageInfo(null)
    }
  }, [])

  useEffect(() => {
    void refreshLocalStorageInfo()
    void getBackupStatus().then(setBackupStatus).catch(() => setMessage('无法读取备份状态，请重试'))
  }, [refreshLocalStorageInfo])

  function handleColorSchemeChange(value: string) {
    const nextColorScheme = value === 'dark' ? 'dark' : 'light'
    setColorScheme(nextColorScheme)
    document.documentElement.style.colorScheme = nextColorScheme
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
      ?.setAttribute('content', nextColorScheme === 'dark' ? '#12151a' : '#f5f6f8')
  }

  async function exportBackupFile(blob: Blob, extension: 'json' | 'xlsx', revision: number) {
    const fileType = extension === 'json' ? 'JSON' : 'Excel'
    const saved = await saveBackupFile(blob, createBackupFileName(extension))
    if (!saved) {
      setMessage('已取消保存备份。')
      return
    }

    await recordBackupExport(revision)
    setBackupStatus(await getBackupStatus())
    setMessage(usesAndroidBackupPicker ? `${fileType} 备份已保存。` : `${fileType} 备份已开始下载。`)
  }

  async function handleJsonExport() {
    try {
      const { data, revision } = await loadBackupSnapshot()
      const blob = new Blob([serializeBackup(data)], {
        type: 'application/json'
      })

      await exportBackupFile(blob, 'json', revision)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '导出失败。')
    }
  }

  async function handleExcelExport() {
    try {
      const { serializeExcelBackup } = await import('../lib/excelBackup')
      const { data: { transactions, savingsBuckets, savingsMovements, openingDisposableBalance }, revision } = await loadBackupSnapshot()
      const blob = new Blob([serializeExcelBackup(transactions, savingsBuckets, savingsMovements, openingDisposableBalance)], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      })

      await exportBackupFile(blob, 'xlsx', revision)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '导出失败。')
    }
  }

  async function handleImport() {
    if (!selectedImportFile) {
      setMessage('请先选择要导入的备份文件。')
      return
    }

    try {
      const importResult = await parseImportFile(selectedImportFile)
      setImportMode('merge')
      setPreview(importResult.data)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '导入失败。')
    }
  }

  async function confirmImport() {
    if (!preview) return
    await importBackupData(preview, importMode)
    setPreview(null)
    setSelectedImportFile(null)
    await onChanged()
    await refreshLocalStorageInfo()
    setBackupStatus(await getBackupStatus())
    setImportLinks({ transactions: preview.transactions.length > 0, savings: preview.savingsBuckets.length > 0 || preview.savingsMovements.length > 0 })
    setMessage(importMode === 'restore' ? '已恢复账单、储蓄与初始余额，本机预算已保留。' : '已合并账单与储蓄，本机初始余额和预算已保留。')
  }

  async function handleClearAll() {
    const confirmed = await confirmAction({
      message: '确定清空全部账单、预算、储蓄和初始余额吗？此操作不可恢复。',
      confirmLabel: '清空',
      cancelLabel: '取消',
      destructive: true,
    })

    if (!confirmed) return

    await clearAllData()
    await onChanged()
    await refreshLocalStorageInfo()
    setBackupStatus(await getBackupStatus())
    setImportLinks(null)
    setMessage('已清空全部数据。')
  }

  return (
    <Box component="section" p="md">
      <Title order={2} size="h4" ta="center" mb="sm">设置</Title>
      <Paper p="lg">
        <Stack gap="md">
        <Box>
          <Text fw={700}>外观</Text>
          <Text mt={4} mb="sm" size="sm" c="dimmed">选择记账本的显示主题</Text>
          <SegmentedControl
            fullWidth
            value={colorScheme === 'dark' ? 'dark' : 'light'}
            onChange={handleColorSchemeChange}
            aria-label="显示主题"
            data={[
              { value: 'light', label: <Group gap={6} justify="center"><Sun size={16} aria-hidden />明亮</Group> },
              { value: 'dark', label: <Group gap={6} justify="center"><Moon size={16} aria-hidden />暗色</Group> },
            ]}
          />
        </Box>

        <Divider />

        <Box>
          <Text fw={700}>数据与存储</Text>
          <Text mt={4} mb="sm" size="sm" c="dimmed">{storageMode.description}</Text>
          <LocalStorageCard info={localStorageInfo} />
          {backupStatus && <Box mt="sm">
            <Text size="sm">{backupStatus.lastExportAt ? `${usesAndroidBackupPicker ? '上次保存备份' : '上次发起导出'}：${backupStatus.lastExportAt}` : '尚未导出备份'}</Text>
            <Text size="xs" c="dimmed">{backupStatus.lastExportAt ? `导出后有 ${backupStatus.changes} 次账单、储蓄或余额变更` : '建议先导出一份备份'}。{!usesAndroidBackupPicker && '下载后请确认文件已保存。'}</Text>
          </Box>}
        </Box>

        <Divider />

        <Button type="button" disabled={busy} onClick={() => void run(handleJsonExport)}>
          导出 JSON
        </Button>
        <Button color="blue" type="button" disabled={busy} onClick={() => void run(handleExcelExport)}>
          导出 Excel
        </Button>
        <FileInput
          label="导入备份"
          accept=".json,.xls,.xlsx,application/json"
          value={selectedImportFile}
          disabled={busy}
          onChange={(file) => {
            setSelectedImportFile(file)
            setImportLinks(null)
            setMessage(file ? `已选择文件：${file.name}` : '')
          }}
          clearable
        />
        <Button type="button" onClick={() => void run(handleImport)} disabled={!selectedImportFile || busy}>
          预览导入
        </Button>

        <Button color="red" variant="light" type="button" disabled={busy} onClick={() => void run(handleClearAll)}>
          清空全部数据
        </Button>

        {message && <Alert color="blue">{message}</Alert>}
        {importLinks && <Group gap="xs">
          {importLinks.transactions && <Button variant="light" size="compact-sm" onClick={onOpenTransactions}>查看账单</Button>}
          {importLinks.savings && <Button variant="light" size="compact-sm" onClick={onOpenSavings}>查看储蓄</Button>}
        </Group>}

        <Text ta="center" size="xs" c="dimmed">
          版本 v{__APP_VERSION__} · 更新于 {versionUpdatedAt}
        </Text>
        </Stack>
      </Paper>
      <Modal opened={preview !== null} onClose={() => { if (!busy) setPreview(null) }} title="确认导入内容" centered closeOnClickOutside={!busy} closeOnEscape={!busy}>
        {preview && <Stack>
          <Text size="sm">账单 {preview.transactions.length} 笔 · 储蓄目标 {preview.savingsBuckets.length} 项 · 储蓄流水 {preview.savingsMovements.length} 条</Text>
          <SegmentedControl disabled={busy} fullWidth value={importMode} onChange={(value) => setImportMode(value as ImportMode)} data={[{ value: 'merge', label: '合并到本机' }, { value: 'restore', label: '恢复账单与储蓄' }]} />
          <Alert color={importMode === 'restore' ? 'orange' : 'blue'}>
            {importMode === 'restore'
              ? '将替换本机全部账单、储蓄目标、储蓄流水和初始余额。本机预算与外观设置会保留。建议先导出当前数据。'
              : '保留本机现有记录；相同 ID 使用文件中的记录覆盖。本机初始余额与预算保持不变。换手机恢复余额请选择“恢复账单与储蓄”。'}
          </Alert>
          <Button color={importMode === 'restore' ? 'orange' : 'ink'} loading={busy} onClick={() => void run(confirmImport)}>{importMode === 'restore' ? '确认替换并恢复' : '确认合并'}</Button>
        </Stack>}
      </Modal>
    </Box>
  )
}
function LocalStorageCard({ info }: { info: LocalStorageInfo | null | undefined }) {
  const description = info === undefined
    ? '正在读取存储空间...'
    : info === null
      ? '数据保存在本机，当前环境未提供空间用量信息'
      : `已用 ${formatStorageSize(info.usage)} / 可用额度 ${formatStorageSize(info.quota)}`

  return (
    <Box className="local-storage-card" role="status" aria-label={`本机存储，${description}`}>
      <Group gap="sm" wrap="nowrap">
        <Box className="local-storage-card__icon" aria-hidden="true">
          <HardDrive size={17} strokeWidth={1.8} />
        </Box>
        <Box miw={0} flex={1}>
          <Text size="sm" fw={700} lh={1.25}>本机存储</Text>
          <Text mt={2} size="xs" c="dimmed" truncate>{description}</Text>
        </Box>
      </Group>
      <Progress
        mt="sm"
        value={info?.percentage ?? 0}
        size={6}
        aria-label="本机存储使用比例"
      />
    </Box>
  )
}
