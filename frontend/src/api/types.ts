// 与 backend/app/schemas.py 一一对应（接口契约 v1.1）
export type Exchange = 'SH' | 'SZ' | 'BJ'
export type Period = 'daily' | 'weekly' | 'monthly'
export type Adjust = 'qfq' | 'hfq' | 'none'
export type EventType = 'filing' | 'schedule' | 'release' | 'milestone' | 'streaming' | 'notice' | 'report' | 'window'

export interface Health { status: string; source: string; version: string }

export interface SearchItem {
  code: string
  name: string
  exchange: Exchange
  board: string
  pinyin: string
  sw_l2: string
}

export interface Quote {
  code: string
  symbol: string
  name: string
  exchange: Exchange
  board: string
  limit_pct: number
  price: number
  change: number
  change_pct: number
  open: number
  high: number
  low: number
  prev_close: number
  volume: number // 手
  amount: number // 元
  turnover_rate: number // %
  amplitude: number // %
  pe_ttm: number | null
  market_cap: number // 元
  sw_l1: string
  sw_l2: string
  tags: string[]
  status: 'trading' | 'closed' | 'suspended'
  ts: string
  source: string
}

export interface Bar { time: string; open: number; high: number; low: number; close: number; volume: number }

export interface MarketEvent { date: string; type: EventType; title: string; source: string; end_date?: string | null }

export interface KlineResp { code: string; period: Period; adjust: Adjust; bars: Bar[]; events: MarketEvent[]; source: string }

export interface SectorMember { code: string; name: string; sw_l2: string; price: number; change_pct: number; market_cap: number }

export interface CalendarWindow { name: string; start: string; end: string }

export interface SectorResp {
  id: string
  name: string
  sub_industries: string[]
  avg_change_pct: number
  members: SectorMember[]
  calendar: CalendarWindow[]
  source: string
}
