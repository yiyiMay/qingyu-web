// 与后端一一对应（接口契约 v1.2：v1.1 的行情接口 + 第 2 周新增的 intel）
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

export interface Indices { items: { name: string; value: number; change_pct: number }[]; ts: string; source: string }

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

/* ---------------- 场外信息（第 2 周） ---------------- */
export type IntelKind = 'news' | 'notice' | 'report'
export type IntelFilter = 'all' | IntelKind | 'work'
export type IntelStatus = 'kept' | 'merged' | 'weak' | 'ad' | 'short'

export interface IntelSimilar { title: string; media: string; url: string; published_at: string }

export interface IntelItem {
  id: number
  stock_code: string
  kind: IntelKind
  kind_label: string
  source: string
  media: string
  title: string // 清洗后标题
  clean_content: string
  raw_title: string
  raw_content: string
  url: string
  published_at: string // YYYY-MM-DD HH:MM
  fetched_at: string
  matched: string
  work: string // 传媒：关联作品
  image: string // 报道自己的配图地址，没有为空
  relevance: number
  heat: number
  dup: number
  similar: IntelSimilar[]
  status?: IntelStatus // 只在 view=raw 时有
  status_label?: string
}

export interface IntelSourceStat {
  source: string
  label: string
  ok: boolean
  fetched: number
  inserted: number
  skipped: number
  error: string
  detail: number // 这次读了几篇新闻正文
  detail_failed: number
}

/** 关键词对应到的股票：公司名里包含它，或者它是这家公司的作品 */
export interface IntelResolved { code: string; name: string; via: 'name' | 'work'; work: string }

export interface IntelStats { at: string; seconds: number; fetched: number; inserted: number; skipped: number; sources: IntelSourceStat[] }

export interface IntelFetchResp extends IntelStats {
  query: string
  code: string
  name: string
  is_media: boolean
  offline: boolean
  all_failed: boolean
  resolved: IntelResolved[]
  note: string
}

export interface IntelResp {
  query: string
  code: string
  keyword: string
  name: string
  is_media: boolean
  works: { title: string; type: string; count: number }[]
  view: 'clean' | 'raw'
  sort: 'time' | 'heat'
  source: IntelFilter
  total: number
  total_raw: number
  total_clean: number
  dropped: { merged: number; weak: number; ad: number; short: number }
  counts: Record<IntelFilter, number>
  last_fetch: IntelStats | null
  has_sample: boolean
  resolved: IntelResolved[]
  items: IntelItem[]
}

export interface SectorCard {
  key: string
  code: string
  name: string
  change_pct: number | null
  work: string
  type: string
  count: number
  sources: number
  latest_at: string
  headline: string
  brief: string
  heat: number
  image: string
  image_media: string
  image_url: string
  rating: { org: string; rating: string; date: string; title: string; url: string } | null
  notices_30d: number
  items: { title: string; media: string; url: string; published_at: string; dup: number }[]
}

export interface IntelSectorResp {
  id: string
  cards: SectorCard[]
  total_cards: number
  calendar_news: { title: string; media: string; url: string; published_at: string; code: string; name: string }[]
  updated: Record<string, string | null>
  members_with_data: number
  total_members: number
}

/* ---------------- 档期和股价 ---------------- */
export interface WindowStat {
  name: string
  start: string
  end: string
  status: 'done' | 'ongoing' | 'upcoming'
  from_date: string | null // 算涨跌用的起点：档期开始前最后一个交易日
  to_date: string | null // 终点：档期结束当天或之后第一个交易日（进行中的是最新交易日）
  sector_pct: number | null // 影视院线成分股的平均涨跌
  bench_pct: number | null // 同期沪深 300
  excess: number | null
  n: number
  /** 每只成分股在这个档期的涨跌；counted 为 true 的才计入平均 */
  detail: { code: string; name: string; sw_l2: string; counted: boolean; pct: number }[]
}
export interface WindowsResp {
  id: string
  today: string
  active: string | null
  next: { name: string; start: string; days: number }
  cinema: { code: string; name: string; change_pct: number; why: string }[]
  windows: WindowStat[]
  source: string
}
