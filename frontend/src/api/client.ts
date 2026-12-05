import type { Health, Indices, IntelFetchResp, IntelFilter, IntelResp, IntelSectorResp, KlineResp, Period, Quote, SearchItem, SectorResp, WindowsResp } from './types'

/** 后端地址：部署到学校服务器时构建参数 VITE_API_BASE=/（同源）；本地默认 http://localhost:8000 */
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

interface Opts { signal?: AbortSignal; method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number }

async function request<T>(path: string, opts: Opts = {}): Promise<T> {
  const ctrl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    ctrl.abort()
  }, opts.timeoutMs ?? TIMEOUT_MS)
  const onAbort = () => ctrl.abort()
  opts.signal?.addEventListener('abort', onAbort)
  const wakeTimer = warmed ? undefined : setTimeout(() => setWaking(true), WAKING_AFTER_MS)

  let res: Response
  try {
    res = await fetch(API_BASE + path, {
      method: opts.method ?? 'GET',
      signal: ctrl.signal,
      headers: opts.body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    })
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
  indices: (o?: Opts) => request<Indices>('/api/indices', o),
  search: (q: string, o?: Opts) => request<SearchItem[]>(`/api/search?q=${enc(q)}&limit=8`, o),
  quote: (code: string, o?: Opts) => request<Quote>(`/api/quote/${enc(code)}`, o),
  kline: (code: string, period: Period, o?: Opts) =>
    request<KlineResp>(`/api/kline/${enc(code)}?period=${period}&adjust=qfq&limit=120`, o),
  sector: (l2?: string, o?: Opts) =>
    request<SectorResp>(`/api/sector/sw-media${l2 ? `?l2=${enc(l2)}` : ''}`, o),
  windows: (o?: Opts) => request<WindowsResp>('/api/sector/sw-media/windows', o),

  /** 读已入库的场外信息（不联网） */
  intel: (query: string, p: { source?: IntelFilter; sort?: 'time' | 'heat'; view?: 'clean' | 'raw' } = {}, o?: Opts) =>
    request<IntelResp>(`/api/intel?query=${enc(query)}&source=${p.source ?? 'all'}&sort=${p.sort ?? 'time'}&view=${p.view ?? 'clean'}`, o),
  /** 抓取 → 清洗 → 去重入库。只有调用它才会联网；offline=true 时改读本地存好的真实样本 */
  intelFetch: (query: string, offline = false) =>
    request<IntelFetchResp>('/api/intel/fetch', { method: 'POST', body: { query, offline }, timeoutMs: 150_000 }),
  /** 传媒板块：已入库资讯按作品汇总 */
  intelSector: (o?: Opts) => request<IntelSectorResp>('/api/intel/sector/sw-media', o),
}
