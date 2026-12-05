import { useEffect } from 'react'
import type { Quote } from '../api/types'
import StockLink, { MediaLink, WatchLink } from '../components/StockLink'
import { DistChart, Gauge, Turnover } from '../components/MarketCharts'
import SearchBar from '../components/SearchBar'
import Sparkline from '../components/Sparkline'
import { useQuotes } from '../hooks/useQuotes'
import { dir, pct, price } from '../lib/format'
import { type Bench, benchOf, benchText, useIndices } from '../lib/benchmark'
import { HOT_CODES, QUICK, distBucket } from '../lib/marketDemo'
import { posterFor } from '../lib/posters'
import { useWatchlist } from '../lib/settings'
import { setTipOverrides } from '../lib/tips'

function QuoteRow({ code, q, i, bench }: { code: string; q: Quote | null | undefined; i: number; bench: Bench }) {
  const win = q && bench.pct != null ? q.change_pct > bench.pct : null
  return (
    <StockLink className="qrow" code={code}>
      <span className="n">{q?.name ?? code}<small>{code}{win != null && <em className={`vs ${win ? 'win' : 'lose'}`}>{win ? '跑赢大盘' : '跑输大盘'}</em>}</small></span>
      {q && q.source === 'mock' ? <Sparkline seed={+code + i} up={q.change_pct >= 0} w={72} h={28} /> : <span />}
      {q ? <span className="p num">{price(q.price)}<small className={dir(q.change_pct) || 'flat'}>{pct(q.change_pct)}</small></span>
        : <span className="p xs muted">{q === null ? '暂无行情' : '…'}</span>}
    </StockLink>
  )
}

const MINIS = ['综艺', '动画电影', '剧集', '游戏']
const HOME_WATCH = 4 // 首页的自选小模块最多放几只，其余去「我的自选」页看

export default function Home() {
  useEffect(() => { document.title = '晴雨 · A 股行情' }, [])
  const watch = useWatchlist()
  const quotes = useQuotes([...new Set([...watch.slice(0, HOME_WATCH), ...HOT_CODES])])
  const idx = useIndices()
  const bench = benchOf(idx)
  const mine = watch.slice(0, HOME_WATCH).map((c) => quotes[c]).filter((q): q is Quote => !!q)
  const winners = bench.pct == null ? [] : mine.filter((q) => q.change_pct > bench.pct!)
  // 涨跌分布还是示意数据：只有行情也是模拟的时候，才把自选股标到图上，免得真假混在一起
  const allMock = mine.length > 0 && mine.every((q) => q.source === 'mock')
  const marks: Record<number, string[]> = {}
  if (allMock) mine.forEach((q) => { const b = distBucket(q.change_pct); if (b >= 0) (marks[b] ??= []).push(q.name) })
  const items = idx?.items ?? []
  const strongest = items.length ? items.reduce((a, b) => (b.change_pct > a.change_pct ? b : a)) : null
  const ups = items.filter((x) => x.change_pct > 0).length

  useEffect(() => {
    if (!items.length) return
    const o: Record<string, { now: string }> = {
      idxHead: { now: `四个指数 ${ups} 涨 ${items.length - ups} 跌，${strongest!.name}${strongest!.change_pct >= 0 ? '最强' : '跌得最少'}（${pct(strongest!.change_pct)}）。` },
    }
    items.forEach((x, i) => { o[`idx${i}`] = { now: `${pct(x.change_pct)}，${Math.abs(x.change_pct) < 0.5 ? '变化不大' : x.change_pct > 0 ? '上涨' : '下跌'}${Math.abs(x.change_pct) >= 2 ? '，幅度不小' : ''}。` } })
    setTipOverrides(o)
    return () => setTipOverrides({})
  }, [idx]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <div className="hero">
        <div className="hero-in">
          <h1>晴雨行情</h1>
          <p className="sub">A 股行情与资讯 · 输入代码、名称、拼音首字母或关键词</p>
          <SearchBar size="hero" placeholder="300413 / 芒果超媒 / mgcm / 短剧" autoFocus />
          <div className="quick">{idx ? `行情时间 ${idx.ts}` : '正在取行情…'}　｜　大家在搜：{QUICK.map(([c, n]) => <StockLink key={c} code={c}>{n}</StockLink>)}</div>
        </div>
        <div className="idx-head"><span data-k="idxHead">大盘指数</span>先看整体，再看个股 {idx?.source === 'mock' && <span className="tag mk">示意数据</span>}</div>
        <div className="idx-row">
          {(items.length ? items : Array.from({ length: 4 }, () => null)).map((d, i) => (
            <div className="glass idx no-ul" data-k={`idx${i}`} key={i}>
              <span className="nm">{d?.name ?? '…'}</span>
              {d && idx?.source === 'mock' ? <Sparkline seed={(i + 3) * 977} up={d.change_pct >= 0} w={84} h={40} /> : <span />}
              <span className="v num">{d ? price(d.value) : '—'}</span>{d && <span className={`chg-pill num ${dir(d.change_pct)}`}>{pct(d.change_pct)}</span>}
            </div>
          ))}
        </div>
        <div className="guide"><b className="l">怎么看这四个指数</b>四个指数分工不同：上证看上海市场，深证看深圳市场，创业板看成长型公司，沪深 300 看大公司。新手先记住一个就够：<b>沪深 300 是"平均水平"的尺子</b>，你的股票涨得比它多就算跑赢大盘。</div>
      </div>
      <div className="today"><b className="l">今天一句话</b>
        {strongest ? `四个指数 ${ups} 涨 ${items.length - ups} 跌，${strongest.name} ${pct(strongest.change_pct)}。` : ''}
        {mine.length && bench.pct != null ? `首页这 ${mine.length} 只自选里有 ${winners.length} 只跑赢了${benchText(bench, pct)}。` : mine.length ? '' : '你还没有自选股。'}
        下面的市场温度、涨跌分布和成交额目前还是示意数据。
      </div>

      <div className="grid" style={{ marginTop: 18 }}>
        <div className="card c4">
          <div className="notch"><span className="pill">示意数据</span></div>
          <h2 className="ch"><span data-k="temp">市场温度</span></h2>
          <div className="gauge-wrap">
            <div className="gauge"><Gauge value={0.62} /><div className="c"><b className="num">62</b><span>偏暖</span></div></div>
            <div className="breadth">
              <div data-k="rise" className="no-ul"><span className="muted">上涨</span><b className="num up">3,126</b></div>
              <div data-k="flat" className="no-ul"><span className="muted">平盘</span><b className="num flat">168</b></div>
              <div data-k="fall" className="no-ul"><span className="muted">下跌</span><b className="num down">2,071</b></div>
            </div>
          </div>
          <div className="temp-foot">
            <span className="tag" data-k="limitUp">涨停 58</span><span className="tag" data-k="limitDown">跌停 9</span><span className="tag" data-k="vsYday">较昨日 +8</span>
          </div>
          <div className="guide"><b className="l">怎么用</b>温度高的日子，你的股票却跌了，多半是它自己的原因，去看它的资讯；温度低的日子大部分人都在亏，不用只怪自己选错了股。</div>
        </div>

        <div className="card c8">
          <h2 className="ch"><span data-k="dist">涨跌分布</span> <span className="more">示意数据</span></h2>
          <DistChart mine={marks} />
          <div className="dist-sum"><span data-k="median">中位数涨跌 <b className="up">+0.38%</b></span><span data-k="big5">涨超 5% <b>251</b> 家</span><span data-k="drop5">跌超 5% <b>94</b> 家</span></div>
          <div className="guide"><b className="l">跟你有什么关系</b>这张图是用来给你的股票"排名次"的：只看自己股票的涨跌，看不出它今天算好还是算差；放到全市场里比一比才知道。{allMock ? '▲ 标的是你的自选股落在哪一组。' : '目前分布是示意数据，所以没有把你的自选股标上去。'}</div>
        </div>

        <div className="card c4">
          <h2 className="ch"><span data-k="watch">我的自选</span> <WatchLink className="more more-link">全部 {watch.length} 只 →</WatchLink></h2>
          <div className="qlist">
            {watch.length ? watch.slice(0, HOME_WATCH).map((c, i) => <QuoteRow key={c} code={c} q={quotes[c]} i={i} bench={bench} />) : <p className="muted" style={{ fontSize: 13 }}>还没有自选。在个股页点「加入自选」。</p>}
          </div>
          {watch.length > HOME_WATCH && <WatchLink className="more-row">还有 {watch.length - HOME_WATCH} 只，去「我的自选」看全部 →</WatchLink>}
          <div className="guide"><b className="l">和大盘比一比</b>{benchText(bench, pct) || '沪深 300'} 是"平均水平"。{winners.length ? `${winners.map((q) => q.name).join('、')}比它强，算跑赢。` : '自选里今天没有跑赢它的。'}</div>
        </div>
        <div className="card c4">
          <h2 className="ch"><span data-k="hot">热门</span> <span className="more">示例</span></h2>
          <div className="qlist">{HOT_CODES.map((c, i) => <QuoteRow key={c} code={c} q={quotes[c]} i={i} bench={bench} />)}</div>
        </div>
        <div className="card c4">
          <h2 className="ch"><span data-k="turnover">两市成交额</span> <span className="more">示意数据</span></h2>
          <div className="turn-big"><b className="num">1.32</b><span className="muted">万亿</span><span className="chg-pill up num">+11.9%</span></div>
          <Turnover />
          <div className="legend"><span><i style={{ background: 'var(--grad)' }} />今天</span><span><i style={{ background: '#c7c8d2' }} />昨天</span></div>
          <div className="guide"><b className="l">怎么看</b>蓝线在虚线上方，说明今天同一时间的成交比昨天多。上涨时成交也放大，说明这次上涨有资金支持。</div>
        </div>

        <MediaLink className="media-tile">
          <div style={{ position: 'relative' }}>
            <span className="xs" style={{ color: '#6cb6ff', letterSpacing: '.08em' }}>MEDIA CHANNEL</span>
            <h2>传媒频道</h2>
            <p>影视、综艺、剧集、游戏的资讯和股价放在一起看：哪部作品在被讨论，对应哪家公司，报道了多少。</p>
            <span className="go pill grad">进入频道 →</span>
          </div>
          <div className="minis">
            {MINIS.map((t) => <div key={t}><div className="art" dangerouslySetInnerHTML={{ __html: posterFor(t) }} /><span>{t}</span></div>)}
          </div>
        </MediaLink>
      </div>
    </div>
  )
}
