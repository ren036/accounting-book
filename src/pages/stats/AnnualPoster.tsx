import { useEffect, useState } from 'react'
import { Button, Group, Modal, Stack, Text, UnstyledButton } from '@mantine/core'
import { Download, Image, Share2 } from 'lucide-react'
import { saveBackupFile as saveFile, usesAndroidBackupPicker } from '../../lib/saveBackupFile'
import { drawAnnualPoster } from './drawAnnualPoster'
import type { AnnualData } from './reportFormat'

function canShareImage(file: File) {
  try {
    return !!navigator.share && !!navigator.canShare?.({ files: [file] })
  } catch {
    return false
  }
}

export function AnnualPoster({ report, comparisonNote }: { report: AnnualData; comparisonNote: string }) {
  const [opened, setOpened] = useState(false)
  const [image, setImage] = useState<{ file: File; url: string; shareable: boolean }>()
  const [busy, setBusy] = useState(false)
  const [zoom, setZoom] = useState(false)
  const [message, setMessage] = useState('')
  const saveLabel = usesAndroidBackupPicker ? '保存图片' : '下载图片'

  useEffect(() => {
    if (!opened) return
    let closed = false
    let url: string | undefined
    setImage(undefined)
    setMessage('')
    setZoom(false)
    drawAnnualPoster(report, comparisonNote).then(file => {
      if (closed) return
      url = URL.createObjectURL(file)
      setImage({ file, url, shareable: canShareImage(file) })
    }).catch(() => {
      if (!closed) setMessage('未能生成长图，请关闭预览后重试。')
    })
    return () => {
      closed = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [opened, report, comparisonNote])

  async function exportImage(share: boolean) {
    if (!image || busy) return
    setBusy(true)
    setMessage('')
    try {
      const { file } = image
      if (share) await navigator.share({ files: [file] })
      else if (await saveFile(file, file.name)) {
        setMessage(usesAndroidBackupPicker ? '图片已保存。' : '图片已开始下载。')
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) {
        setMessage(share ? `无法分享，请点击「${saveLabel}」。` : '未能保存图片，请重试。')
      }
    } finally {
      setBusy(false)
    }
  }

  return <>
    <Button variant="default" leftSection={<Image size={17} />} onClick={() => setOpened(true)}>生成年度长图</Button>
    <Modal opened={opened} onClose={() => { if (!busy) setOpened(false) }} onExitTransitionEnd={() => setImage(undefined)}
      title="年度长图预览" size="lg"
      closeButtonProps={{ 'aria-label': '关闭预览', disabled: busy }} centered>
      <Stack gap="sm">
        {image ? <>
          <div className="poster-scroll">
            <UnstyledButton aria-label={zoom ? '缩小长图' : '放大长图'} onClick={() => setZoom(!zoom)}
              style={{ display: 'block', width: zoom ? 'max(100%, 660px)' : '100%', cursor: zoom ? 'zoom-out' : 'zoom-in' }}>
              <img style={{ width: '100%', display: 'block' }} src={image.url} alt="年度收支、同比、逐月收支及主要支出分类" />
            </UnstyledButton>
          </div>
          <Text size="xs" c="dimmed">图片含收支金额和分类，不含账单备注。点按图片可{zoom ? '缩小' : '放大'}。</Text>
          <Group grow wrap="nowrap">
            <Button disabled={busy} leftSection={<Download size={16} />} onClick={() => void exportImage(false)}>{saveLabel}</Button>
            {image.shareable && <Button variant="default" disabled={busy} leftSection={<Share2 size={16} />}
              onClick={() => void exportImage(true)}>分享图片</Button>}
          </Group>
        </> : !message && <Text role="status">正在生成长图…</Text>}
        {message && <Text size="sm" role="status">{message}</Text>}
      </Stack>
    </Modal>
  </>
}
