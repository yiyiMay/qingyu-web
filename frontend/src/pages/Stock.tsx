import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import type { IntelResp, Period } from '../api/types'
import IntelPanel from '../components/IntelPanel'
import KlineChart from '../components/KlineChart'
import { ErrorView, NotFound, Skeleton } from '../components/StateViews'
import { IntelSide, QingyuCard, StatList, StockHero, klineReading, stockTips, todayLine } from '../components/StockParts'
import { useRequest } from '../hooks/useRequest'
import { benchOf, useIndices } from '../lib/benchmark'
import { isCode } from '../lib/format'
import { lastStock } from '../lib/settings'
import { setTipOverrides } from '../lib/tips'

const PERIODS: { key: string; period: Period; label: string }[] = [
  { key: 'day', period: 'daily', label: '日 K' },
  { key: 'week', period: 'weekly', label: '周 K' },
  { key: 'month', period: 'monthly', label: '月 K' },
]

/** 行情取不到的股票（退市、代码不存在，或行情源暂时连不上）：没有价格和 K 线，资讯照样能抓 */
function StockLite({ code, why }: { code: string; why: string }) {
  const [intel, setIntel] = useState<IntelResp | null>(null)
  const [bad, setBad] = useState(false)
  // 不是 A 股代码时，资讯接口会返回 404
  const probe = useRequest(`probe:${code}`, (s) => api.intel(code, {}, { signal: s }))
  useEffect(() => { setBad(probe.error?.status === 404) }, [probe.error])
  useEffect(() => { document.title = `${intel?.name || code} · 晴雨` }, [intel, code])
  if (bad) return <NotFound code={code} />
  return (
    <div>
      <div className="crumb"><Link to="/">‹ 市场</Link><span>/ 个股</span></div>
      <div className="shero">
        <div className="shead">
          <div className="nm"><h1>{intel?.name || code}</h1><div className="xs muted num">{intel?.name ? code : '更新一次资讯后会显示名称'}</div></div>
          <div className="act"><span className="tag mk">没有行情</span></div>
        </div>
        <p className="muted" style={{ marginTop: 12, fontSize: 13, position: 'relative' }}>{why}所以这里没有价格和 K 线。资讯与公告不受影响，仍然可以更新。</p>
      </div>
      <div className="grid kbox">
        <div className="c8"><IntelPanel query={code} isStock onData={setIntel} /></div>
        <div className="c4"><IntelSide intel={intel} isMedia={!!intel?.is_media} /></div>
      </div>
    </div>
  )
}

export default function Stock() {
  const { code = '' } = useParams()
  const [sp, setSp] = useSearchParams()
  const p = PERIODS.find((x) => x.key === sp.get('p')) ?? PERIODS[0]
  const valid = isCode(code)
  const [intel, setIntel] = useState<IntelResp | null>(null)
  const bench = benchOf(useIndices())

  // 行情快照与 K 线并行请求；切换周期时只重新请求 K 线。日 K 另外留一份给"今天一句话"用
  const quote = useRequest(`quote:${code}`, (s) => api.quote(code, { signal: s }), valid)
  const kline = useRequest(`kline:${code}:${p.period}`, (s) => api.kline(code, p.period, { signal: s }), valid)
  const daily = useRequest(`kline:${code}:daily`, (s) => api.kline(code, 'daily', { signal: s }), valid && p.period !== 'daily')
  const dayBars = (p.period === 'daily' ? kline.data : daily.data)?.bars

  useEffect(() => { setIntel(null); if (valid) lastStock.set(code) }, [code, valid])
  useEffect(() => {
    document.title = quote.data ? `${quote.data.name} ${quote.data.code} · 晴雨` : `${code} · 晴雨`
  }, [quote.data, code])
  useEffect(() => {
    if (quote.data) setTipOverrides(stockTips(quote.data, dayBars, bench))
    return () => setTipOverrides({})
  }, [quote.data, dayBars, bench.pct, bench.demo])

  if (!valid) return <NotFound code={code} invalid />
  if (quote.error) {
    if (quote.error.status === 400) return <NotFound code={code} invalid />
    if (quote.error.status === 404) return <StockLite code={code} why="没有查到这只股票的行情，可能已经退市，或者代码不存在。" />
    if (quote.error.status === 502) return <StockLite code={code} why="行情源暂时连不上（一分钟后刷新页面会重试）。" />
    return <ErrorView message={quote.error.message} onRetry={() => { quote.reload(); kline.reload() }} />
  }
  if (!quote.data) return <Skeleton />

  const q = quote.data
  const isMedia = q.sw_l1 === '传媒' || !!intel?.is_media
  return (
    <div>
      <div className="crumb"><Link to="/">‹ 市场</Link><span>/ {[q.sw_l1, q.sw_l2].filter(Boolean).join(' / ') || '个股'}</span></div>
      <StockHero q={q} />
      <div className="today"><b className="l">今天一句话</b>{todayLine(q, dayBars, bench)}</div>

      <div className="grid kbox">
        <div className="card c9">
          <div className="ktool">
            <div className="seg no-ul" data-k="period">
              {PERIODS.map((x) => (
                <button key={x.key} type="button" className={x.key === p.key ? 'on' : ''}
                  onClick={() => setSp(x.key === 'day' ? {} : { p: x.key }, { replace: true })}>{x.label}</button>
              ))}
            </div>
            <div className="legend">
              <span data-k="candle">K 线</span>
              <span data-k="ma5"><i style={{ background: '#ff9f0a' }} />MA5</span>
              <span data-k="ma20"><i style={{ background: 'var(--accent)' }} />MA20</span>
              <span data-k="vol">成交量</span><span data-k="qfq">前复权</span>
            </div>
          </div>
          {kline.error ? (
            <div className="chart-msg">K 线加载失败：{kline.error.message} <button type="button" className="linkbtn" onClick={kline.reload}>重试</button></div>
          ) : kline.data ? (
            <div className={kline.loading ? 'dim' : ''}><KlineChart bars={kline.data.bars} events={kline.data.events} unit={p.period === 'daily' ? '天' : p.period === 'weekly' ? '周' : '个月'} /></div>
          ) : (
            <div className="sk" style={{ height: 'var(--chart-h)', marginTop: 10 }} />
          )}
          <div className="guide candle-guide">
            <svg width="250" height="128" viewBox="0 0 250 128" fontSize="11" fill="#6e6e73" aria-hidden="true">
              <line x1="40" y1="8" x2="40" y2="118" style={{ stroke: 'var(--up)' }} strokeWidth="2" /><rect x="29" y="30" width="22" height="58" rx="2" style={{ fill: 'var(--up)' }} />
              <text x="58" y="12">最高</text><text x="58" y="34">收盘</text><text x="58" y="92">开盘</text><text x="58" y="121">最低</text>
              <line x1="160" y1="8" x2="160" y2="118" style={{ stroke: 'var(--down)' }} strokeWidth="2" /><rect x="149" y="30" width="22" height="58" rx="2" style={{ fill: 'var(--down)' }} />
              <text x="178" y="12">最高</text><text x="178" y="34">开盘</text><text x="178" y="92">收盘</text><text x="178" y="121">最低</text>
            </svg>
            <p><b className="l" style={{ display: 'block', fontSize: 11.5, color: 'var(--accent)' }}>K 线怎么看</b>每根柱子是一{p.period === 'daily' ? '天' : p.period === 'weekly' ? '周' : '个月'}。<b className="up">红色</b>：收盘比开盘高，涨了；<b className="down">绿色</b>：收盘比开盘低，跌了。粗的部分是开盘到收盘，上下细线是最高和最低价。横着的灰色虚线是最新收盘价，右边一列数字是价格。图上方那行小字（开、高、低、收）和右边、下边的刻度都可以悬停看解释。<br />{dayBars && dayBars.length > 5 ? klineReading(dayBars) : ''}</p>
          </div>
        </div>

        <div className="c3" style={{ display: 'grid', gap: 18, alignContent: 'start' }}>
          <QingyuCard />
          <StatList q={q} />
        </div>

        <div className="c8"><IntelPanel query={code} isStock mockQuote={q.source === 'mock'} onData={setIntel} /></div>
        <div className="c4"><IntelSide intel={intel} isMedia={isMedia} /></div>
      </div>
    </div>
  )
}
