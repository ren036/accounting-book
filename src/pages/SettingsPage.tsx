import { useCallback, useEffect, useState } from 'react'
import { Alert, Box, Button, SimpleGrid, FileInput, Group, Modal, Paper, SegmentedControl, Stack, Text, Title, useMantineColorScheme } from '@mantine/core'
import { Archive, Database, FileDown, FileUp, Moon, Palette, Settings, Sun, Trash2 } from 'lucide-react'
import { PalettePicker } from './settings/PalettePicker'
import { syncThemeColor } from '../theme'
import { PageHeading } from '../ui/layout'
import type { Transaction } from '../domain/transaction'
import { isFullBackup, serializeBackup, type BackupData } from '../lib/backup'
import { createBackupFileName } from '../lib/backupFileName'
import { csvTemplate, readCsvTransactions } from '../lib/csvImport'
import { parseImportFile } from '../lib/importBackup'
import {
  clearAllData,
  getBackupStatus, importBackupData, importNewTransactions, loadBackupSnapshot, recordBackupExport, type ImportMode,
} from '../lib/db'
import { saveBackupFile, usesAndroidBackupPicker } from '../lib/saveBackupFile'
import { confirmAction } from '../ui/feedback'
import { useAsyncAction } from '../hooks/useAsyncAction'
import { usePageState } from '../context/PageStateContext'
import type { LedgerMutation } from '../context/AppDataContext'
import { CsvImportPreview } from './settings/CsvImportPreview'

const versionUpdatedAt = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
}).format(new Date(__APP_BUILD_TIME__))

type SettingsPageProps = {
  transactions: Transaction[]
  mutateLedger: LedgerMutation
  onOpenTransactions: () => void
  onOpenSavings: () => void
}

type ImportPreview = { kind: 'backup'; data: BackupData } | { kind: 'csv'; transactions: Transaction[] }

export function SettingsPage({ transactions, mutateLedger, onOpenTransactions, onOpenSavings }: SettingsPageProps) {
  const { colorScheme, setColorScheme } = useMantineColorScheme()
  const [message, setMessage] = usePageState('settings-message', '')
  const [selectedImportFile, setSelectedImportFile] = useState<File | null>(null)
  const { busy, run } = useAsyncAction()
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [importLinks, setImportLinks] = usePageState<{ transactions: boolean; savings: boolean } | null>('settings-import-links', null)
  const [importMode, setImportMode] = useState<ImportMode>('merge')
  const [backupStatus, setBackupStatus] = useState<Awaited<ReturnType<typeof getBackupStatus>> | null>(null)
  const [backupStatusUnavailable, setBackupStatusUnavailable] = useState(false)
  const fullBackup = preview?.kind === 'backup' && isFullBackup(preview.data) ? preview.data : null
  const pendingCsvRows = getPendingCsvRows(preview, transactions)

  const refreshBackupStatus = useCallback(async () => {
    try {
      setBackupStatus(await getBackupStatus())
      setBackupStatusUnavailable(false)
    } catch {
      setBackupStatus(null)
      setBackupStatusUnavailable(true)
    }
  }, [])

  useEffect(() => {
    void refreshBackupStatus()
  }, [refreshBackupStatus])

  function handleColorSchemeChange(value: string) {
    const nextColorScheme = value === 'dark' ? 'dark' : 'light'
    setColorScheme(nextColorScheme)
    syncThemeColor()
  }

  async function exportBackupFile(blob: Blob, extension: 'json' | 'xlsx', revision: number) {
    const fileType = extension === 'json' ? 'JSON' : 'Excel'
    const saved = await saveBackupFile(blob, createBackupFileName(extension))
    if (!saved) {
      setMessage('已取消保存备份。')
      return
    }

    await recordBackupExport(revision, extension)
    await refreshBackupStatus()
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
      setMessage('请先选择要导入的文件。')
      return
    }

    try {
      if (selectedImportFile.name.toLowerCase().endsWith('.csv')) {
        setPreview({ kind: 'csv', transactions: await readCsvTransactions(selectedImportFile) })
        return
      }
      const importResult = await parseImportFile(selectedImportFile)
      setImportMode('merge')
      setPreview({ kind: 'backup', data: importResult.data })
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '导入失败。')
    }
  }

  async function downloadCsvTemplate() {
    const saved = await saveBackupFile(new Blob([csvTemplate], { type: 'text/csv' }), '记账本导入模板.csv')
    setMessage(saved ? usesAndroidBackupPicker ? 'CSV 模板已保存。' : 'CSV 模板已开始下载。' : '已取消保存 CSV 模板。')
    setImportLinks(null)
  }

  function completeImport(message: string, links: { transactions: boolean; savings: boolean }) {
    setPreview(null)
    setSelectedImportFile(null)
    setImportLinks(links)
    setMessage(message)
  }

  async function confirmImport() {
    if (!preview) return
    if (preview.kind === 'csv') {
      let result: Awaited<ReturnType<typeof importNewTransactions>>
      await mutateLedger(async () => { result = await importNewTransactions(preview.transactions) }, () => {
        const summary = `CSV 导入完成，新增 ${result.added} 笔${result.skipped > 0 ? `，跳过 ${result.skipped} 笔已导入账单` : ''}。`
        completeImport(summary, { transactions: result.added > 0 || result.skipped > 0, savings: false })
      })
    } else {
      const { data } = preview
      await mutateLedger(() => importBackupData(data, importMode), () => {
        const summary = importMode === 'restore'
          ? fullBackup ? '已恢复完整账本，外观设置已保留。' : '已恢复账单、储蓄与初始余额，本机预算和模板已保留。'
          : fullBackup ? '已合并账单与储蓄，并补入缺少的预算和模板。本机初始余额已保留。' : '已合并账单与储蓄，本机初始余额、预算和模板已保留。'
        completeImport(summary, {
          transactions: data.transactions.length > 0,
          savings: data.savingsBuckets.length > 0 || data.savingsMovements.length > 0,
        })
      })
    }
    await refreshBackupStatus()
  }

  async function handleClearAll() {
    const confirmed = await confirmAction({
      message: '确定清空全部账单、模板、周期提醒、预算、储蓄和初始余额吗？此操作不可恢复。',
      confirmLabel: '清空',
      cancelLabel: '取消',
      destructive: true,
    })

    if (!confirmed) return

    await mutateLedger(clearAllData, () => {
      setImportLinks(null)
      setMessage('已清空全部数据。')
    })
    await refreshBackupStatus()
  }

  return (
    <Stack component="section" className="journal-page settings-page" gap="md">
      <PageHeading title="设置" icon={Settings} />
      <Paper className="appearance-sheet" p="md">
        <Title order={3} size="h5"><Palette size={18} aria-hidden />外观</Title>
        <Group className="display-mode" gap="xs" justify="space-between" wrap="nowrap">
          <Text size="sm">显示模式</Text>
          <SegmentedControl
            value={colorScheme === 'dark' ? 'dark' : 'light'}
            onChange={handleColorSchemeChange}
            aria-label="显示主题"
            data={[
              { value: 'light', label: <Group gap={5} justify="center" wrap="nowrap"><Sun size={16} aria-hidden />明亮</Group> },
              { value: 'dark', label: <Group gap={5} justify="center" wrap="nowrap"><Moon size={16} aria-hidden />暗色</Group> },
            ]}
          />
        </Group>
        <PalettePicker />
      </Paper>

      <Paper className="storage-sheet" p="md">
        <Title order={3} size="h5"><Database size={18} aria-hidden />数据与存储</Title>
        <Text mt={4} size="sm" c="dimmed">账本仅保存在本机。换机请导出 JSON，包含预算、模板和周期提醒。Excel 仅包含账单、储蓄和初始余额。</Text>
        {backupStatusUnavailable && <Text mt="sm" size="xs" c="dimmed">暂时无法读取备份状态</Text>}
        {backupStatus && <Box mt="sm">
          <Text size="sm">{backupStatus.lastJsonAt
            ? `${usesAndroidBackupPicker ? '上次保存完整备份' : '上次发起完整备份'}：${backupStatus.lastJsonAt}`
            : '尚未导出完整 JSON 备份'}</Text>
          {backupStatus.lastExportAt && backupStatus.lastExportAt !== backupStatus.lastJsonAt &&
            <Text size="xs" c="dimmed">最近一次导出：{backupStatus.lastExportAt}</Text>}
          <Text size="xs" c="dimmed">{backupStatus.lastJsonAt && `此后有 ${backupStatus.changes} 次变更。`}距上次完整备份满 7 天且有变更时，首页会提醒。{!usesAndroidBackupPicker && '下载后请确认文件已保存。'}</Text>
        </Box>}
        <SimpleGrid className="export-actions" cols={2} spacing="xs" mt="md">
          <Button variant="light" px="xs" leftSection={<Archive size={16} aria-hidden />} type="button" disabled={busy} onClick={() => void run(handleJsonExport)}>
            导出 JSON
          </Button>
          <Button variant="light" px="xs" leftSection={<FileDown size={16} aria-hidden />} type="button" disabled={busy} onClick={() => void run(handleExcelExport)}>
            导出 Excel
          </Button>
        </SimpleGrid>
      </Paper>

      <Paper p="md">
        <Stack gap="sm">
          <FileInput
            label={<span className="section-heading"><FileUp size={18} aria-hidden />导入文件</span>}
            placeholder="选择本机文件"
            description="支持 JSON / Excel 备份和 CSV 账单。CSV 首行填写列名。"
            accept=".json,.xls,.xlsx,.csv,application/json,text/csv"
            value={selectedImportFile}
            disabled={busy}
            onChange={(file) => {
              setSelectedImportFile(file)
              setImportLinks(null)
              setMessage(file ? `已选择文件：${file.name}` : '')
            }}
            clearable
          />
          <Button type="button" size="compact-sm" variant="subtle" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => void run(downloadCsvTemplate)}>
            下载 CSV 模板
          </Button>
          <Button type="button" onClick={() => void run(handleImport)} disabled={!selectedImportFile || busy}>
            预览导入
          </Button>

          {message && <Alert color="blue">{message}</Alert>}
          {importLinks && <Group gap="xs">
            {importLinks.transactions && <Button variant="light" size="compact-sm" onClick={onOpenTransactions}>查看账单</Button>}
            {importLinks.savings && <Button variant="light" size="compact-sm" onClick={onOpenSavings}>查看储蓄</Button>}
          </Group>}
        </Stack>
      </Paper>
      <Paper component="section" aria-labelledby="danger-heading" className="danger-sheet" p="md">
        <Title id="danger-heading" order={3} size="h5" c="red">危险操作</Title>
        <Text mt={4} mb="md" size="sm" c="dimmed">清空后无法撤销。请先导出完整 JSON 备份并确认文件已保存。</Text>
        <Button color="red" variant="light" type="button" fullWidth leftSection={<Trash2 size={16} aria-hidden />} disabled={busy} onClick={() => void run(handleClearAll)}>
          清空全部数据
        </Button>
      </Paper>
      <Text ta="center" size="xs" c="dimmed">
        版本 v{__APP_VERSION__} · 更新于 {versionUpdatedAt}
      </Text>
      <Modal opened={preview !== null} onClose={() => { if (!busy) setPreview(null) }} title={preview?.kind === 'csv' ? 'CSV 导入预览' : '确认导入内容'} centered closeOnClickOutside={!busy} closeOnEscape={!busy}>
        {preview?.kind === 'csv' && <CsvImportPreview rows={pendingCsvRows} skipped={preview.transactions.length - pendingCsvRows.length} busy={busy} onConfirm={() => void run(confirmImport)} />}
        {preview?.kind === 'backup' && <Stack>
          <Text size="sm">账单 {preview.data.transactions.length} 笔 · 储蓄目标 {preview.data.savingsBuckets.length} 项 · 储蓄流水 {preview.data.savingsMovements.length} 条</Text>
          {fullBackup && <Text size="sm">总预算 {fullBackup.budgets.length} 项 · 分类预算 {fullBackup.categoryBudgets.length} 项 · 模板 {fullBackup.billTemplates.length} 个（含周期提醒）</Text>}
          <SegmentedControl disabled={busy} fullWidth value={importMode} onChange={(value) => setImportMode(value as ImportMode)}
            data={[{ value: 'merge', label: '合并到本机' }, { value: 'restore', label: fullBackup ? '恢复完整账本' : '恢复账单与储蓄' }]} />
          <Alert color={importMode === 'restore' ? 'orange' : 'blue'}>
            {importMode === 'restore'
              ? <>
                {fullBackup
                  ? '将替换本机全部账单、储蓄、初始余额、预算、模板和周期提醒，文件中记录为零的项目也会被清空。'
                  : '将替换本机全部账单、储蓄和初始余额。保留现有预算、模板和周期提醒。'}
                外观设置保留。请先导出当前账本。
              </>
              : <>
                同 ID 的账单和储蓄记录会被文件内容覆盖。本机初始余额保持不变。
                {fullBackup ? '只补入缺少的预算和模板，冲突时保留本机预算、模板和提醒进度。' : '本机预算、模板和周期提醒保持不变。'}
              </>}
          </Alert>
          <Button color={importMode === 'restore' ? 'orange' : 'ink'} loading={busy} onClick={() => void run(confirmImport)}>{importMode === 'restore' ? '确认替换并恢复' : '确认合并'}</Button>
        </Stack>}
      </Modal>
    </Stack>
  )
}

function getPendingCsvRows(preview: ImportPreview | null, transactions: Transaction[]): Transaction[] {
  if (preview?.kind !== 'csv') return []
  const existingIds = new Set(transactions.map(({ id }) => id))
  return preview.transactions.filter(({ id }) => !existingIds.has(id))
}
