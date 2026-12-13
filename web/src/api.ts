import { useEffect, useState } from 'react'

export class RequestError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message)
  }
}

export async function api<T>(path: string, options: {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
} = {}): Promise<T> {
  const result = await fetch(`/api${path}`, {
    method: options.method,
    headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  })
  if (!result.ok) {
    const error = await result.json().catch(() => ({}))
    throw new RequestError(error.error || 'İstek tamamlanamadı. Tekrar dene.', result.status, error.code)
  }
  return result.status === 204 || !result.headers.get('Content-Type')?.includes('application/json')
    ? undefined as T
    : await result.json()
}

interface RemoteState<T> {
  path: string
  data?: T
  error?: string
}

export function useRemote<T>(path: string | null, revision = 0) {
  const [state, setState] = useState<RemoteState<T> | null>(null)
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    api<T>(path, { signal: controller.signal })
      .then(data => {
        if (!controller.signal.aborted) setState({ path, data })
      })
      .catch(error => {
        if (!controller.signal.aborted) setState({ path, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [path, revision])

  const current = state?.path === path ? state : null
  return {
    data: current?.data,
    error: current?.error,
    loading: Boolean(path && !current),
  }
}

export function errorMessage(error: unknown) {
  return error instanceof RequestError ? error.message : 'Bağlantı kurulamadı. Tekrar dene.'
}
