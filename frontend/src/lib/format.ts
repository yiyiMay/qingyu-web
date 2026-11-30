const nf2 = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** 价格：千分位 + 两位小数 */
export const price = (v: number) => nf2.format(v)

/** 带正负号；负号用真正的减号 − */
export const signed = (v: number, digits = 2) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(digits)

export const pct = (v: number) => signed(v) + '%'

/** 金额（元）→ 万 / 亿 / 万亿 */
export const yuan = (v: number) =>
  v >= 1e12 ? (v / 1e12).toFixed(2) + ' 万亿' : v >= 1e8 ? (v / 1e8).toFixed(1) + ' 亿' : v >= 1e4 ? (v / 1e4).toFixed(1) + ' 万' : v.toFixed(0)

/** 成交量（手） */
export const lots = (v: number) => (v >= 1e4 ? (v / 1e4).toFixed(2) + ' 万手' : `${Math.round(v)} 手`)

/** 涨跌对应的 className：上涨 up、下跌 down、平盘为空 */
export const dir = (v: number) => (v > 0 ? 'up' : v < 0 ? 'down' : '')

export const isCode = (s: string) => /^\d{6}$/.test(s)

/** "2026-11-27T15:00:00+08:00" → "11-27 15:00" */
export const shortTs = (ts: string) => `${ts.slice(5, 10)} ${ts.slice(11, 16)}`
