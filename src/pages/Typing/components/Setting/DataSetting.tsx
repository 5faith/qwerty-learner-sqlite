import SettingScroll from './SettingScroll'
import styles from './index.module.css'
import type { ExportProgress, ImportProgress } from '@/utils/db/data-export'
import { exportDatabase, importDatabase } from '@/utils/db/data-export'
import * as Progress from '@radix-ui/react-progress'
import { useCallback, useState } from 'react'

export default function DataSetting() {
  const [isExporting, setIsExporting] = useState(false)
  const [exportProgress, setExportProgress] = useState(0)

  const [isImporting, setIsImporting] = useState(false)
  const [importProgress, setImportProgress] = useState(0)

  const exportProgressCallback = useCallback(({ totalRows, completedRows, done }: ExportProgress) => {
    if (done) {
      setIsExporting(false)
      setExportProgress(100)
      return true
    }
    if (totalRows) {
      setExportProgress(Math.floor((completedRows / totalRows) * 100))
    }

    return true
  }, [])

  const onClickExport = useCallback(() => {
    setExportProgress(0)
    setIsExporting(true)
    exportDatabase(exportProgressCallback)
  }, [exportProgressCallback])

  const importProgressCallback = useCallback(({ totalRows, completedRows, done }: ImportProgress) => {
    if (done) {
      setIsImporting(false)
      setImportProgress(100)
      return true
    }
    if (totalRows) {
      setImportProgress(Math.floor((completedRows / totalRows) * 100))
    }

    return true
  }, [])

  const onStartImport = useCallback(() => {
    setImportProgress(0)
    setIsImporting(true)
  }, [])

  const onClickImport = useCallback(() => {
    importDatabase(onStartImport, importProgressCallback)
  }, [importProgressCallback, onStartImport])

  return (
    <SettingScroll>
      <div className={styles.tabContent}>
        <div className={styles.section}>
          <span className={styles.sectionLabel}>数据导出</span>
          <span className={styles.sectionDescription}>
            用户的练习数据和设置保存在部署服务器的 SQLite 数据库中。如果您需要迁移到其他部署环境，或希望保留一份离线备份，
            可以使用这里的导出功能。为了保留您的练习进度，建议您定期备份数据。
          </span>
          <span className="pl-4 text-left text-sm font-bold leading-tight text-red-500">为了您的数据安全，请不要修改导出的数据文件。</span>
          <div className="flex h-3 w-full items-center justify-start px-5">
            <Progress.Root
              className="translate-z-0 relative h-2 w-11/12 transform  overflow-hidden rounded-full bg-gray-200"
              value={exportProgress}
            >
              <Progress.Indicator
                className="cubic-bezier(0.65, 0, 0.35, 1) h-full w-full bg-indigo-400 transition-transform duration-500 ease-out"
                style={{ transform: `translateX(-${100 - exportProgress}%)` }}
              />
            </Progress.Root>
            <span className="ml-4 w-10 text-xs font-normal text-gray-600">{`${exportProgress}%`}</span>
          </div>

          <button
            className="my-btn-primary ml-4 disabled:bg-gray-300"
            type="button"
            onClick={onClickExport}
            disabled={isExporting}
            title="导出数据"
          >
            导出数据
          </button>
        </div>
        <div className={styles.section}>
          <span className={styles.sectionLabel}>数据导入</span>
          <span className={styles.sectionDescription}>
            请注意，导入数据将<strong className="text-sm font-bold text-red-500"> 完全覆盖 </strong>当前数据。请谨慎操作。
          </span>

          <div className="flex h-3 w-full items-center justify-start px-5">
            <Progress.Root
              className="translate-z-0 relative h-2 w-11/12 transform  overflow-hidden rounded-full bg-gray-200"
              value={importProgress}
            >
              <Progress.Indicator
                className="cubic-bezier(0.65, 0, 0.35, 1) h-full w-full bg-indigo-400 transition-transform duration-500 ease-out"
                style={{ transform: `translateX(-${100 - importProgress}%)` }}
              />
            </Progress.Root>
            <span className="ml-4 w-10 text-xs font-normal text-gray-600">{`${importProgress}%`}</span>
          </div>

          <button
            className="my-btn-primary ml-4 disabled:bg-gray-300"
            type="button"
            onClick={onClickImport}
            disabled={isImporting}
            title="导入数据"
          >
            导入数据
          </button>
        </div>
      </div>
    </SettingScroll>
  )
}
