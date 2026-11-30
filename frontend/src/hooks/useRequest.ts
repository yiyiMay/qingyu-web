import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ApiError, wakingStore } from '../api/client'

export interface RequestState<T> {
  data: T | null
  error: ApiError | null
  loading: boolean
  reload: () => void
}

/**
 * 通用请求 hook：key 变化时取消旧请求，并用序号保证慢返回不会覆盖新结果。
 * enabled=false 时不发请求（例如代码格式不合法）。
 */
export function useRequest<T>(key: string, fn: (signal: AbortSignal) => Promise<T>, enabled = true): RequestState<T> {
  const [state, setState] = useState<{ key: string; data: T | null; error: ApiError | null; loading: boolean }>({
    key, data: null, error: null, loading: enabled,
  })
  const [tick, setTick] = useState(0)
  const seq = useRef(0)
  const fnRef = useRef(fn)
  fnRef.current = fn

  useEffect(() => {
    if (!enabled) return
    const my = ++seq.current
    const ctrl = new AbortController()
    setState((s) => ({ key, data: s.key === key ? s.data : null, error: null, loading: true }))
    fnRef.current(ctrl.signal).then(
      (data) => { if (my === seq.current) setState({ key, data, error: null, loading: false }) },
      (e) => {
        if (ctrl.signal.aborted || my !== seq.current) return
        const err = e instanceof ApiError ? e : new ApiError(0, 'UNKNOWN', '未知错误')
        setState({ key, data: null, error: err, loading: false })
      },
    )
    return () => ctrl.abort()
  }, [key, tick, enabled])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  const fresh = state.key === key
  return {
    data: fresh ? state.data : null,
    error: fresh ? state.error : null,
    loading: enabled && (!fresh || state.loading),
    reload,
  }
}

export const useWaking = () => useSyncExternalStore(wakingStore.subscribe, wakingStore.get)
