const API_PREFIX = '/api'

/**
 * 统一的 API 请求封装。
 * 生产环境由 Node 服务同源提供 /api，开发环境由 Vite 代理到本地后端。
 */
export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_PREFIX}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })

  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`
    try {
      const body = (await response.json()) as { error?: string }
      if (body?.error) {
        detail = body.error
      }
    } catch {
      // 响应不是 JSON 时保留状态码信息
    }
    throw new Error(`API ${init?.method ?? 'GET'} ${path} 失败: ${detail}`)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}
