import type { Health, KlineResp, Period, Quote, SearchItem, SectorResp } from './types'

/** 后端地址：部署时用 VITE_API_BASE 指向 Render；本地默认 http://localhost:8000 */
export const API_BASE = ((import.meta.env.VITE_API_BASE as string | undefined) || 'http://localhost:8000').replace(/\/$/, '')

const TIMEOUT_MS = 75_000 // 免费实例冷启动可能接近一分钟
const WAKING_AFTER_MS = 3_000

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message)
  }
}

/* ---- 全局"服务唤醒中"状态：首个请求超过 3 秒仍未返回时置为 true ---- */
let warmed = false
let waking = false
const listeners = new Set<() => void>()
const setWaking = (v: boolean) => {
  if (waking !== v) {
    waking = v
    listeners.forEach((l) => l())
  }
}
export const wakingStore = {
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  get: () => waking,
}

interface Opts { signal?: AbortSignal }

async function request<T>(path: string, opts: Opts = {}): Promise<T> {
  const ctrl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    ctrl.abort()
  }, TIMEOUT_MS)
  const onAbort = () => ctrl.abort()
  opts.signal?.addEventListener('abort', onAbort)
  const wakeTimer = warmed ? undefined : setTimeout(() => setWaking(true), WAKING_AFTER_MS)

  let res: Response
  try {
    res = await fetch(API_BASE + path, { signal: ctrl.signal, headers: { Accept: 'application/json' } })
  } catch (e) {
    if (opts.signal?.aborted) throw e // 用户切换股票导致的取消，不算错误
    if (timedOut) throw new ApiError(0, 'TIMEOUT', '请求超时，请稍后重试')
    throw new ApiError(0, 'NETWORK_ERROR', '无法连接到后端服务')
  } finally {
    clearTimeout(timer)
    clearTimeout(wakeTimer)
    opts.signal?.removeEventListener('abort', onAbort)
  }

  warmed = true
  setWaking(false)
  let body: unknown
  try {
    body = await res.json()
  } catch {
    throw new ApiError(res.status, 'BAD_RESPONSE', '服务返回的不是合法 JSON')
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string; message?: string } })?.error
    throw new ApiError(res.status, err?.code ?? `HTTP_${res.status}`, err?.message ?? '请求失败')
  }
  return body as T
}

const enc = encodeURIComponent

export const api = {
  health: (o?: Opts) => request<Health>('/api/health', o),
  search: (q: string, o?: Opts) => request<SearchItem[]>(`/api/search?q=${enc(q)}&limit=8`, o),
  quote: (code: string, o?: Opts) => request<Quote>(`/api/quote/${enc(code)}`, o),
  kline: (code: string, period: Period, o?: Opts) =>
    request<KlineResp>(`/api/kline/${enc(code)}?period=${period}&adjust=qfq&limit=120`, o),
  sector: (l2?: string, o?: Opts) =>
    request<SectorResp>(`/api/sector/sw-media${l2 ? `?l2=${enc(l2)}` : ''}`, o),
}
