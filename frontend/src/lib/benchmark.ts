import { useEffect, useState } from 'react'
import { api } from '../api/client'
import type { Indices } from '../api/types'

/** 和大盘比较用的基准：沪深 300 今天的涨跌幅。demo 为 true 表示指数是示意数据 */
export interface Bench { pct: number | null; demo: boolean }

let cached: Promise<Indices> | null = null

/** 四个大盘指数；同一次打开页面只取一次 */
export function useIndices(): Indices | null {
  const [d, setD] = useState<Indices | null>(null)
  useEffect(() => {
    let alive = true
    ;(cached ??= api.indices()).then((x) => { if (alive) setD(x) }, () => { cached = null })
    return () => { alive = false }
  }, [])
  return d
}

export const benchOf = (d: Indices | null): Bench => ({
  pct: d?.items.find((i) => i.name.includes('300'))?.change_pct ?? null,
  demo: d?.source === 'mock',
})
/** "沪深 300 +0.25%"，示意数据时带上标注 */
export const benchText = (b: Bench, pct: (v: number) => string) => (b.pct == null ? '' : `沪深 300${b.demo ? '（示意）' : ''} ${pct(b.pct)}`)
