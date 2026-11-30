import { useEffect } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import type { Period } from '../api/types'
import KlineChart from '../components/KlineChart'
import { ErrorView, NotFound, Skeleton, Waking } from '../components/StateViews'
import { IndustryModule, PriceHeader, QingyuCard, StatGrid } from '../components/StockParts'
import { useRequest, useWaking } from '../hooks/useRequest'
import { isCode } from '../lib/format'

const PERIODS: { key: string; period: Period; label: string }[] = [
  { key: 'day', period: 'daily', label: '日 K' },
  { key: 'week', period: 'weekly', label: '周 K' },
  { key: 'month', period: 'monthly', label: '月 K' },
]

export default function Stock() {
  const { code = '' } = useParams()
  const [sp, setSp] = useSearchParams()
  const p = PERIODS.find((x) => x.key === sp.get('p')) ?? PERIODS[0]
  const valid = isCode(code)
  const waking = useWaking()

  // 行情快照与 K 线并行请求；切换周期时只重新请求 K 线
  const quote = useRequest(`quote:${code}`, (s) => api.quote(code, { signal: s }), valid)
  const kline = useRequest(`kline:${code}:${p.period}`, (s) => api.kline(code, p.period, { signal: s }), valid)

  useEffect(() => {
    document.title = quote.data ? `${quote.data.name} ${quote.data.code} · 晴雨` : `${code} · 晴雨`
  }, [quote.data, code])

  if (!valid) return <NotFound code={code} invalid />
  if (quote.error) {
    if (quote.error.status === 404 || quote.error.status === 400) return <NotFound code={code} invalid={quote.error.status === 400} />
    return <ErrorView message={quote.error.message} onRetry={() => { quote.reload(); kline.reload() }} />
  }
  if (!quote.data) return waking ? <Waking /> : <Skeleton />

  const q = quote.data
  return (
    <div className="stock">
      <div className="dtop">
        <Link to="/">‹ 市场</Link>
        <span className="muted">/ {q.sw_l1} / {q.sw_l2}</span>
      </div>
      <PriceHeader q={q} />
      <div className="sbody">
        <div className="card">
          <div className="ctool">
            <div className="seg" role="group" aria-label="周期">
              {PERIODS.map((x) => (
                <button
                  key={x.key}
                  type="button"
                  aria-pressed={x.key === p.key}
                  onClick={() => setSp(x.key === 'day' ? {} : { p: x.key }, { replace: true })}
                >
                  {x.label}
                </button>
              ))}
            </div>
            <div className="legend">
              <span><b style={{ color: '#ff9f0a' }}>━</b> MA5</span>
              <span><b style={{ color: 'var(--blue)' }}>━</b> MA20</span>
              <span>前复权</span>
            </div>
          </div>
          {kline.error ? (
            <div className="chart-msg">K 线加载失败：{kline.error.message} <button type="button" className="linkbtn" onClick={kline.reload}>重试</button></div>
          ) : kline.data ? (
            <div className={kline.loading ? 'dim' : ''}>
              <KlineChart bars={kline.data.bars} events={kline.data.events} />
            </div>
          ) : (
            <div className="sk" style={{ height: 'var(--chart-h)' }} />
          )}
        </div>
        <div className="card">
          <StatGrid q={q} />
          <QingyuCard />
        </div>
      </div>
      <IndustryModule q={q} />
    </div>
  )
}
