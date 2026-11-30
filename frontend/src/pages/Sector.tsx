import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import type { CalendarWindow } from '../api/types'
import { ErrorView, Waking } from '../components/StateViews'
import { useRequest, useWaking } from '../hooks/useRequest'
import { dir, pct } from '../lib/format'
import { GLOSSARY } from '../lib/mediaDemo'

/** 热力格底色：涨跌越大颜色越深 */
export const heatBg = (p: number) =>
  `color-mix(in srgb, ${p >= 0 ? 'var(--up)' : 'var(--down)'} ${Math.min(92, 28 + Math.abs(p) * 18).toFixed(0)}%, #1c1c1e)`

const dayOfYear = (mmdd: string) => {
  const [m, d] = mmdd.split('-').map(Number)
  return (Date.UTC(2026, m - 1, d) - Date.UTC(2026, 0, 1)) / 864e5
}

function ReleaseCalendar({ windows }: { windows: CalendarWindow[] }) {
  const now = new Date()
  const today = dayOfYear(`${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`)
  const active = windows.find((w) => {
    let a = dayOfYear(w.start); const b = dayOfYear(w.end)
    if (a > b) a = 0
    return a <= today && today <= b
  })
  return (
    <>
      <div className="cal" role="img" aria-label="档期日历">
        <div className="ax">{Array.from({ length: 12 }, (_, i) => <span key={i}>{i + 1} 月</span>)}</div>
        {windows.map((w) => {
          let a = dayOfYear(w.start); const b = dayOfYear(w.end)
          if (a > b) a = 0 // 跨年的元旦档只画 1 月这一段
          const long = b - a > 20
          return (
            <div
              key={w.name}
              className="blk"
              title={`${w.name} ${w.start}–${w.end}`}
              style={{ left: `${(a / 365) * 100}%`, width: `max(10px, ${((b - a + 1) / 365) * 100}%)`, top: long ? 22 : 46, background: w === active ? '#2997ff' : '#3a3a3e' }}
            >
              {long ? w.name : ''}
            </div>
          )
        })}
        <div className="now" style={{ left: `${(today / 365) * 100}%` }}><span>今天</span></div>
      </div>
      <p className="xs muted cal-note">
        {windows.map((w) => `${w.name} ${w.start}–${w.end}`).join(' · ')}。档期边界为行业惯例的近似值，春节档每年随农历变动。
        {active && <> 当前处于 <b style={{ color: '#2997ff' }}>{active.name}</b>。</>}
      </p>
    </>
  )
}

export default function Sector() {
  const [sp, setSp] = useSearchParams()
  const l2 = sp.get('l2') ?? ''
  const waking = useWaking()
  const all = useRequest('sector:all', (s) => api.sector(undefined, { signal: s }))
  const sel = useRequest(`sector:${l2}`, (s) => api.sector(l2, { signal: s }), l2 !== '')
  const view = l2 ? sel : all

  useEffect(() => { document.title = '传媒频道 · 晴雨' }, [])

  return (
    <div className="theater" data-channel="media">
      {all.error ? (
        <ErrorView message={all.error.message} onRetry={all.reload} />
      ) : !all.data ? (
        waking ? <Waking /> : <div className="page-pad"><div className="sk" style={{ height: 420 }} /></div>
      ) : (
        <div className="theater-in">
          <div className="th-head">
            <div>
              <h1>传媒</h1>
              <span className="muted small">申万一级行业 · 示例成分 {all.data.members.length} 只 · 放映厅主题</span>
            </div>
            <div className="th-avg">
              <span className="muted xs">成分等权平均涨跌（{all.data.source === 'mock' ? '模拟' : all.data.source}）</span>
              <b className={`num ${dir(all.data.avg_change_pct)}`}>{pct(all.data.avg_change_pct)}</b>
            </div>
          </div>

          <div className="chips" role="group" aria-label="二级行业">
            {['', ...all.data.sub_industries].map((x) => (
              <button key={x || 'all'} type="button" className="chip" aria-pressed={x === l2}
                onClick={() => setSp(x ? { l2: x } : {}, { replace: true })}>
                {x || '全部'}
              </button>
            ))}
          </div>

          {view.loading && !view.data ? (
            <div className="sk" style={{ height: 210 }} />
          ) : view.data && view.data.members.length ? (
            <div className="heat">
              {view.data.members.map((m) => (
                <Link key={m.code} to={`/s/${m.code}`} style={{ background: heatBg(m.change_pct) }}>
                  <span><b className="hn">{m.name}</b><small>{m.code} · {m.sw_l2}</small></span>
                  <b className="num">{pct(m.change_pct)}</b>
                </Link>
              ))}
            </div>
          ) : (
            <div className="empty">
              <h2>示例数据暂未覆盖「{l2}」</h2>
              <p className="muted">真实版本会从申万行业成分接口读取，这里如实告诉你为什么是空的。</p>
            </div>
          )}

          <h2 className="th-h">档期日历</h2>
          <ReleaseCalendar windows={all.data.calendar} />

          <h2 className="th-h">术语速查</h2>
          <div className="gl">
            {GLOSSARY.map((g) => <div key={g.term}><b>{g.term}</b>{g.text}</div>)}
          </div>
        </div>
      )}
    </div>
  )
}
