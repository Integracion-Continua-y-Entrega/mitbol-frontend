import { useCallback, useEffect, useState } from 'react'
import { requestApi } from './config'

type Result<T> = { key: string; status: 'success'; data: T } | { key: string; status: 'error'; message: string }

export function useApi<T>(path: string, parse: (value: unknown) => T) {
  const request = useCallback(
    (path: string, signal: AbortSignal) => requestApi(path, signal).then(parse),
    [parse],
  )
  return useRequest(path, request)
}

export function useRequest<T>(path: string, request: (path: string, signal: AbortSignal) => Promise<T>) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result<T> | null>(null)
  const key = `${path}:${attempt}`
  const retry = useCallback(() => setAttempt(value => value + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    request(path, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ key, status: 'success', data })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setResult({ key, status: 'error', message: error instanceof Error ? error.message : 'Error inesperado al consultar el backend.' })
      })
    return () => controller.abort()
  }, [path, request, key])

  return {
    result: result?.key === key ? result : { status: 'loading' as const },
    retry,
  }
}
