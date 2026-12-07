import { apiRequest } from './api'
import { atomWithStorage } from 'jotai/utils'

/**
 * 设置项在应用启动时先从服务端加载到内存，之后 atomWithStorage 仍按同步方式读取。
 * 这样可以避免首屏先渲染默认值、再跳变为数据库中的值。
 */
const settingsCache = new Map<string, unknown>()

export async function hydrateSettings(): Promise<void> {
  try {
    const settings = await apiRequest<Record<string, unknown>>('/settings')
    Object.entries(settings).forEach(([key, value]) => settingsCache.set(key, value))
    console.info(`[settings] 已从服务端加载 ${Object.keys(settings).length} 项设置`)
  } catch (error) {
    console.error('[settings] 加载服务端设置失败，将使用默认值', error)
  }
}

export function getCachedSetting<T>(key: string, fallback: T): T {
  return settingsCache.has(key) ? (settingsCache.get(key) as T) : fallback
}

export function setCachedSetting(key: string, value: unknown): void {
  settingsCache.set(key, value)
  apiRequest(`/settings/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: JSON.stringify({ value }),
  }).catch((error) => console.error(`[settings] 保存设置 ${key} 失败`, error))
}

export function removeCachedSetting(key: string): void {
  settingsCache.delete(key)
  apiRequest(`/settings/${encodeURIComponent(key)}`, { method: 'DELETE' }).catch((error) =>
    console.error(`[settings] 删除设置 ${key} 失败`, error),
  )
}

/**
 * 创建使用服务端设置表的 jotai 存储 atom。
 * 读取同步命中内存缓存，写入异步同步到数据库。
 */
export function atomWithSettingsStorage<Value>(key: string, initialValue: Value) {
  return atomWithStorage(key, initialValue, {
    getItem: (storageKey, storageInitialValue) => getCachedSetting(storageKey, storageInitialValue),
    setItem: (storageKey, newValue) => setCachedSetting(storageKey, newValue),
    removeItem: (storageKey) => removeCachedSetting(storageKey),
  })
}
