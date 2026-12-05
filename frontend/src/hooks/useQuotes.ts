import { useEffect, useState } from 'react'
import { api } from '../api/client'
import type { Quote } from '../api/types'

/** 并行取多只股票的行情；取不到的（不在模拟数据里）值为 null */
export function useQuotes(codes: string[]): Record<string, Quote | null | undefined> {
  const key = codes.join(',')
  const [map, setMap] = useState<Record<string, Quote | null | undefined>>({})
  useEffect(() => {
    const ctrl = new AbortController()
    key.split(',').filter(Boolean).forEach((c) => {
      api.quote(c, { signal: ctrl.signal }).then(
        (q) => setMap((m) => ({ ...m, [c]: q })),
        () => { if (!ctrl.signal.aborted) setMap((m) => ({ ...m, [c]: null })) },
      )
    })
    return () => ctrl.abort()
  }, [key])
  return map
}
