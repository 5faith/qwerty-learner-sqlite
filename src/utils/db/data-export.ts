import type { IChapterRecord, IReviewRecord, IWordRecord } from './record'
import { getCurrentDate, recordDataAction } from '..'
import { apiRequest } from '@/utils/api'

export type ExportProgress = {
  totalRows?: number
  completedRows: number
  done: boolean
}

export type ImportProgress = {
  totalRows?: number
  completedRows: number
  done: boolean
}

type ExportData = {
  settings: Record<string, unknown>
  wordRecords: IWordRecord[]
  chapterRecords: IChapterRecord[]
  reviewRecords: IReviewRecord[]
}

type ImportResult = {
  wordRecords: number
  chapterRecords: number
  reviewRecords: number
}

export async function exportDatabase(callback: (exportProgress: ExportProgress) => boolean) {
  const [pako, { saveAs }] = await Promise.all([import('pako'), import('file-saver')])

  callback({ completedRows: 0, done: false })
  const data = await apiRequest<ExportData>('/export')
  const json = JSON.stringify(data)
  const compressed = pako.gzip(json)
  const compressedBlob = new Blob([compressed])
  const currentDate = getCurrentDate()
  saveAs(compressedBlob, `Qwerty-Learner-User-Data-${currentDate}.gz`)

  const wordCount = data.wordRecords?.length ?? 0
  const chapterCount = data.chapterRecords?.length ?? 0
  callback({ totalRows: wordCount + chapterCount, completedRows: wordCount + chapterCount, done: true })
  recordDataAction({ type: 'export', size: compressedBlob.size, wordCount, chapterCount })
}

export async function importDatabase(onStart: () => void, callback: (importProgress: ImportProgress) => boolean) {
  const [pako] = await Promise.all([import('pako')])

  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'application/gzip'
  input.addEventListener('change', async () => {
    const file = input.files?.[0]
    if (!file) return

    onStart()
    callback({ completedRows: 0, done: false })

    try {
      const compressed = await file.arrayBuffer()
      const json = pako.ungzip(compressed, { to: 'string' })
      const payload = JSON.parse(json)

      // 服务端同时兼容新格式与旧版本 Dexie 导出的数据
      const result = await apiRequest<ImportResult>('/import', {
        method: 'POST',
        body: JSON.stringify(payload),
      })

      const totalRows = result.wordRecords + result.chapterRecords
      callback({ totalRows, completedRows: totalRows, done: true })
      recordDataAction({ type: 'import', size: file.size, wordCount: result.wordRecords, chapterCount: result.chapterRecords })
    } catch (error) {
      console.error('[data] 导入数据失败', error)
      callback({ completedRows: 0, done: true })
      alert('导入失败，请确认数据文件来自 Qwerty Learner，并查看服务端日志')
    }
  })

  input.click()
}
