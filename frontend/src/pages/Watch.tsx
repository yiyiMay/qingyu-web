import { useEffect, useState } from 'react'
import type { Quote } from '../api/types'
import StockLink from '../components/StockLink'
import { useQuotes } from '../hooks/useQuotes'
import { benchOf, benchText, useIndices } from '../lib/benchmark'
import { dir, pct, price, yuan } from '../lib/format'
import { WL_LIMIT, useWatchlist, watchlist } from '../lib/settings'

type Sort = 'added' | 'pct'

/** 我的自选：所有收藏的股票集中在一页。点一行在新标签页打开个股。 */
export default function Watch() {
  const list = useWatchlist()
  const quotes = useQuotes(list)
  const bench = benchOf(useIndices())
  const [sort, setSort] = useState<Sort>('added')
  useEffect(() => { document.title = `我的自选（${list.length}）· 晴雨` }, [list.length])

  const rows = list.map((code, i) => ({ code, i, q: quotes[code] }))
  if (sort === 'pct') rows.sort((a, b) => (b.q?.change_pct ?? -999) - (a.q?.change_pct ?? -999))
  const loaded = rows.map((r) => r.q).filter((q): q is Quote => !!q)
  const ups = loaded.filter((q) => q.change_pct > 0).length
  const wins = bench.pct == null ? [] : loaded.filter((q) => q.change_pct > bench.pct!)

  return (
    <div>
      <div className="mhead">
        <div>
          <h1>我的自选</h1>
          <span className="muted xs">{list.length} / {WL_LIMIT} 只 · 保存在这台电脑的浏览器里 · 点一行在新标签页打开</span>
        </div>
        {loaded.length > 0 && (
          <div className="avg"><span className="xs muted">今天</span><b className="num" style={{ fontSize: 22 }}><span className="up">{ups} 涨</span> · <span className="down">{loaded.length - ups} 跌</span></b></div>
        )}
      </div>

      {list.length === 0 ? (
        <div className="card intel-empty">
          <b>还没有自选</b>
          <p>用上面的搜索框找到一只股票，在它的页面点「☆ 加入自选」，就会出现在这里。</p>
        </div>
      ) : (
        <div className="card">
          <div className="news-tools" style={{ marginTop: 0 }}>
            <span className="muted" style={{ fontSize: 13 }}>{benchText(bench, pct) ? `${benchText(bench, pct)}，${wins.length} 只跑赢` : ''}</span>
            <div className="seg">
              <button type="button" className={sort === 'added' ? 'on' : ''} onClick={() => setSort('added')}>按加入顺序</button>
              <button type="button" className={sort === 'pct' ? 'on' : ''} onClick={() => setSort('pct')}>按涨跌幅</button>
            </div>
          </div>
          <div className="wtable">
            <div className="wrow whead"><span>名称</span><span>最新价</span><span>涨跌幅</span><span>成交额</span><span>总市值</span><span /></div>
            {rows.map(({ code, q }) => {
              const win = q && bench.pct != null ? q.change_pct > bench.pct : null
              return (
                <div className="wrow" key={code}>
                  <StockLink code={code} className="wname">
                    <b>{q?.name ?? code}</b>
                    <small className="num">{code}{q?.sw_l2 ? ` · ${q.sw_l2}` : ''}{win != null && <em className={`vs ${win ? 'win' : 'lose'}`}>{win ? '跑赢大盘' : '跑输大盘'}</em>}</small>
                  </StockLink>
                  <span className="num">{q ? price(q.price) : q === null ? '—' : '…'}</span>
                  <span className={`num ${q ? dir(q.change_pct) || 'flat' : ''}`}>{q ? <b>{pct(q.change_pct)}</b> : q === null ? '暂无行情' : ''}</span>
                  <span className="num muted">{q ? yuan(q.amount) : ''}</span>
                  <span className="num muted">{q ? yuan(q.market_cap) : ''}</span>
                  <button type="button" className="wdel" onClick={() => watchlist.toggle(code)} aria-label={`把 ${q?.name ?? code} 移出自选`}>移除</button>
                </div>
              )
            })}
          </div>
          <div className="guide"><b className="l">怎么用这一页</b>每天先看这里：哪几只涨、哪几只跌，再和沪深 300 比。跑输大盘的那几只，点进去看它的「资讯与公告」找原因。</div>
        </div>
      )}
    </div>
  )
}
