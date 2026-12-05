import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ApiError, api } from '../api/client'
import type { CalendarWindow, IntelSectorResp, SectorCard, WindowsResp } from '../api/types'
import Sparkline from '../components/Sparkline'
import StockLink from '../components/StockLink'
import { ErrorView } from '../components/StateViews'
import { useRequest } from '../hooks/useRequest'
import { benchOf, benchText, useIndices } from '../lib/benchmark'
import { dir, pct, shortTime } from '../lib/format'
import { GLOSS_HTML } from '../lib/glossary'
import { setTipOverrides } from '../lib/tips'

const SUBNAV: [string, string][] = [['m-members', '成分涨跌'], ['m-cal', '档期日历'], ['m-hot', '热点资讯'], ['m-gloss', '术语速查']]
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const dayOfYear = (mmdd: string) => {
  const [m, d] = mmdd.split('-').map(Number)
  return (Date.UTC(2026, m - 1, d) - Date.UTC(2026, 0, 1)) / 864e5
}
const num = (v: number | null) => (v == null ? '—' : pct(v))

/** 报道自己的配图（外链，不存本地）。加载失败就不显示 */
function Thumb({ src, className }: { src: string; className: string }) {
  const [ok, setOk] = useState(true)
  if (!src || !ok) return null
  return <img className={className} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setOk(false)} />
}

function Calendar({ windows }: { windows: CalendarWindow[] }) {
  const now = new Date()
  const today = dayOfYear(`${now.getMonth() + 1}-${now.getDate()}`)
  const span = (w: CalendarWindow) => { let a = dayOfYear(w.start); const b = dayOfYear(w.end); if (a > b) a = 0; return [a, b] }
  const active = windows.find((w) => { const [a, b] = span(w); return a <= today && today <= b })
  return (
    <div className="cal">
      <div className="ax">{Array.from({ length: 12 }, (_, i) => <span key={i}>{i + 1}月</span>)}</div>
      {windows.map((w) => {
        const [a, b] = span(w)
        const long = b - a > 20
        return (
          <div key={w.name} className={`blk no-ul ${w === active ? 'on' : ''}`} data-tip={`${w.start} 至 ${w.end}`} data-title={w.name}
            style={{ left: `${(a / 365) * 100}%`, width: `max(10px, ${((b - a + 1) / 365) * 100}%)`, top: long ? 18 : 50 }}>{long ? w.name : ''}</div>
        )
      })}
      <div className="now" style={{ left: `${(today / 365) * 100}%` }}><span>今天</span></div>
    </div>
  )
}

/** 档期日历下面的三块，竖着排：档期直接影响谁 → 库里和档期有关的报道 → 今年各档期前后的股价 */
function CalendarInsight({ w, news, mock }: { w: WindowsResp | null; news: IntelSectorResp['calendar_news']; mock: boolean }) {
  const ongoing = w?.windows.find((x) => x.status === 'ongoing')
  const [openRow, setOpenRow] = useState<string | null>(null)
  const [touched, setTouched] = useState(false)
  if (!w) return <div className="sk" style={{ height: 180, marginTop: 14 }} />
  const active = ongoing
  const expanded = touched ? openRow : active?.name ?? null // 默认展开正在进行的档期
  const left = active ? Math.max(0, Math.round((Date.parse(active.end) - Date.parse(w.today)) / 864e5)) : 0
  const shown = w.windows.filter((x) => x.status !== 'upcoming')
  const hasBench = shown.some((x) => x.bench_pct != null)
  const ymd = (d: string) => d.replace(/-/g, '.') // 2026-01-03 → 2026.01.03
  const md = (d: string) => d.slice(5).replace('-', '.')
  const names = w.cinema.map((c) => c.name).join('、')
  const whyTip = `档期是电影集中上映的时间段，票房会直接变成影视院线公司的收入：出品方按比例分账，院线靠卖票。所以这里只算示例成分里和电影直接相关的 ${w.cinema.length} 只：${names}。`
  const whyUse = '其余成分股（数字媒体、游戏、广告、出版）的收入不直接来自票房，没有计入平均。它们在每个档期里的涨跌也算了，点表格里的一行可以展开对照。'
  return (
    <>
      <p className="cal-now">
        {active ? <>现在是 <b>{active.name}</b>（{md(active.start)} - {md(active.end)}），还剩 {left} 天。</> : '现在不在主要档期内。'}
        下一个是 <b>{w.next.name}</b>，{w.next.days} 天后（{md(w.next.start)}）开始。
      </p>

      <h3 className="cal-h"><span className="cal-t" data-tip={whyTip} data-use={whyUse} data-title="为什么是这几只">档期直接影响谁</span> <span>影视院线公司 · 今天{mock ? '（模拟）' : ''}</span></h3>
      <div className="cal-chips">
        {w.cinema.map((c) => (
          <StockLink key={c.code} code={c.code} className="tag">{c.name} <b className={`num ${dir(c.change_pct)}`}>{pct(c.change_pct)}</b></StockLink>
        ))}
      </div>
      <div className="guide"><b className="l">为什么是这 {w.cinema.length} 只</b>{whyTip}{whyUse}</div>

      <h3 className="cal-h">库里和档期有关的报道 <span>标题里有票房、定档、上映等词</span></h3>
      {news.length === 0 ? <p className="xs muted" style={{ marginTop: 6 }}>还没有。更新板块资讯后，这里会列出相关报道。</p> : (
        <div className="cal-news">
          {news.map((n) => (
            <a key={n.url} href={n.url} target="_blank" rel="noreferrer"><time className="num">{shortTime(n.published_at)}</time><span className="tag">{n.name}</span>{n.title}</a>
          ))}
        </div>
      )}

      <h3 className="cal-h">今年各档期前后的股价 <span data-tip={whyTip} data-use={whyUse} data-title={`为什么是这 ${w.cinema.length} 只`}>这 {w.cinema.length} 只的平均{mock ? ' · 模拟行情' : ''}</span><span>· 点一行看每只股票</span></h3>
      <div className={`wintable ${hasBench ? '' : 'nobench'}`}>
        <div className="wr whd"><span>档期</span><span>影视院线</span>{hasBench && <span>沪深 300</span>}{hasBench && <span>差</span>}</div>
        {shown.map((x) => {
          const on = expanded === x.name
          const others = x.detail.filter((d) => !d.counted)
          return (
            <div key={x.name + x.start} className={`wgroup ${on ? 'on' : ''}`}>
              <button type="button" className="wr" aria-expanded={on} onClick={() => { setTouched(true); setOpenRow(on ? null : x.name) }}>
                <span>
                  <b>{x.name}</b> <small>{ymd(x.start)} - {ymd(x.end)}{x.status === 'ongoing' ? ' · 进行中' : ''}</small>
                  {x.from_date && x.to_date && <em>取 {md(x.from_date)} 和 {md(x.to_date)} 的收盘价{x.status === 'ongoing' ? '（最新）' : ''}</em>}
                </span>
                <span className={`num ${x.sector_pct == null ? '' : dir(x.sector_pct)}`}>{num(x.sector_pct)}</span>
                {hasBench && <span className="num muted">{num(x.bench_pct)}</span>}
                {hasBench && <span className={`num ${x.excess == null ? '' : dir(x.excess)}`}><b>{num(x.excess)}</b></span>}
              </button>
              {on && (
                <div className="wdetail">
                  <div><i>计入平均</i>{x.detail.filter((d) => d.counted).map((d) => <StockLink key={d.code} code={d.code} className="tag">{d.name} <b className={`num ${dir(d.pct)}`}>{pct(d.pct)}</b></StockLink>)}</div>
                  {others.length > 0 && <div><i>不计入（不是影视院线）</i>{others.map((d) => <StockLink key={d.code} code={d.code} className="tag">{d.name} <small>{d.sw_l2}</small> <b className={`num ${dir(d.pct)}`}>{pct(d.pct)}</b></StockLink>)}</div>}
                </div>
              )}
            </div>
          )
        })}
      </div>
      <p className="xs muted" style={{ marginTop: 8, lineHeight: 1.7 }}>
        怎么算的：涨跌 = 档期开始前最后一个交易日的收盘价 → 档期结束当天或之后第一个交易日的收盘价（进行中的算到最新），每行第二行写了实际取的两天。"差"是比沪深 300 多涨或少涨了多少。只有 {w.cinema.length} 只示例股票、一年的数据，只能看个大概，不能当规律。
      </p>

      <div className="guide"><b className="l">档期和股价是什么关系</b>档期前，市场会根据预售和排片提前"押注"，影视院线股可能先涨；档期中看票房能不能兑现，不及预期时跌得也快。所以要看的不是档期本身，而是"实际票房和大家原先预期的差距"。不属于影视院线的公司（比如做综艺和剧集的平台）也可能在档期里大涨大跌，但原因通常是它自己的作品或消息，不是票房；展开每一行可以看到它们。</div>
    </>
  )
}

function StoryModal({ card, mock, onClose }: { card: SectorCard; mock: boolean; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const chain: [string, string, string, string?][] = [
    ['报道', `${card.count} 篇`, '库里的相关新闻'],
    ['来源', `${card.sources} 家`, '不同媒体'],
    ['公告', `${card.notices_30d} 条`, '公司近 30 天'],
    ['股价', card.change_pct == null ? '—' : pct(card.change_pct), `${card.name}${mock ? ' · 模拟' : ' · 今天'}`, card.change_pct == null ? '' : dir(card.change_pct)],
    ['研报', card.rating?.rating || '暂无', card.rating ? `${card.rating.org} ${card.rating.date.slice(5)}` : '库里没有研报'],
  ]
  return (
    <div className="modal-bg open" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" role="dialog" aria-modal="true">
        <button type="button" className="mclose" onClick={onClose} aria-label="关闭">✕</button>
        <div className="story">
          <div>
            <div className="meta" style={{ marginTop: 0 }}><span className="tag ac2">{card.type}{card.work ? ` · 《${card.work}》` : ''}</span><span>最近一篇 {shortTime(card.latest_at)}</span><span>由 {card.count} 篇资讯整合</span></div>
            <h2 style={{ marginTop: 10 }}>{card.headline}</h2>
            <div className="chain">
              {chain.map(([k, v, sub, cls], j) => (
                <div key={k}><div className={`dot ${j === 3 ? 'hl' : ''}`}>{j + 1}</div><div className="k">{k}</div><div className={`v num ${cls ?? ''}`}>{v}</div><div className="s">{sub}</div></div>
              ))}
            </div>
            <p className="sum">{card.brief}</p>
            <h3 style={{ fontSize: 14, marginTop: 22, color: 'var(--ink2)' }}>来源时间线</h3>
            <div className="tl">
              {card.items.map((x) => (
                <div key={x.url}><time>{shortTime(x.published_at)}</time><span className="tag">{x.media}</span> {x.title}
                  {x.dup > 0 && <span className="xs muted">（另有 {x.dup} 篇相似）</span>}<a href={x.url} target="_blank" rel="noreferrer">原文 ↗</a></div>
              ))}
            </div>
          </div>
          <div className="rel">
            {card.image && (
              <a className="story-pic" href={card.image_url} target="_blank" rel="noreferrer">
                <Thumb src={card.image} className="" />
                <span className="xs muted">图片来自{card.image_media || '原文'}的报道 ↗</span>
              </a>
            )}
            <h3>相关个股</h3>
            <StockLink className="relstock" code={card.code}>
              <div><b>{card.name}</b><div className="xs muted num">{card.code}</div></div>
              {mock ? <Sparkline seed={+card.code} up={(card.change_pct ?? 0) >= 0} w={80} h={32} /> : <span />}
              <div className="px num">{card.change_pct != null && <div className={`xs ${dir(card.change_pct)}`}>{pct(card.change_pct)}</div>}{mock && <div className="xs muted">模拟</div>}</div>
            </StockLink>
            {card.rating && (
              <div className="view"><b>最近一篇研报</b>{card.rating.org}（{card.rating.date}）：{card.rating.title}。评级：{card.rating.rating || '未给出'}。
                <a href={card.rating.url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}> 原文 ↗</a></div>
            )}
            <p className="risk">资讯是真实抓取后按作品名自动归到一起的{mock ? '，股价是模拟数据' : ''}。作品热度和股价之间不一定有因果关系：一部作品通常有多家出品方，对单家公司收入的影响可能很小。不构成投资建议。</p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function Media() {
  const [sp, setSp] = useSearchParams()
  const l2 = sp.get('l2') ?? ''
  const all = useRequest('sector:all', (s) => api.sector(undefined, { signal: s }))
  const sel = useRequest(`sector:${l2}`, (s) => api.sector(l2, { signal: s }), l2 !== '')
  const wins = useRequest('sector:windows', (s) => api.windows({ signal: s }))
  const [ver, setVer] = useState(0)
  const feed = useRequest(`intel-sector:${ver}`, (s) => api.intelSector({ signal: s }))
  const lastFeed = useRef(feed.data)
  if (feed.data) lastFeed.current = feed.data
  const feedData = feed.data ?? lastFeed.current
  const cards = feedData?.cards ?? []
  const [open, setOpen] = useState<SectorCard | null>(null)
  const [sub, setSub] = useState(SUBNAV[0][0])
  const [job, setJob] = useState<{ i: number; n: number; name: string } | null>(null)
  const [done, setDone] = useState('')
  const bench = benchOf(useIndices())

  useEffect(() => { document.title = '传媒频道 · 晴雨' }, [])
  useEffect(() => {
    const d = all.data
    if (!d) return
    const ups = d.members.filter((m) => m.change_pct > 0)
    const vs = bench.pct == null ? '' : `，${d.avg_change_pct > bench.pct ? '比' : '不如'}${benchText(bench, pct)}${d.avg_change_pct > bench.pct ? '强' : ''}`
    setTipOverrides({
      avgMedia: { now: `${pct(d.avg_change_pct)}${vs}。${d.source === 'mock' ? '行情是模拟数据。' : ''}` },
      members: { now: `${d.members.length} 只里 ${ups.length} 涨 ${d.members.length - ups.length} 跌${d.members[0] ? `，${d.members[0].name}${d.members[0].change_pct >= 0 ? '涨得最多' : '跌得最少'}` : ''}。` },
    })
    return () => setTipOverrides({})
  }, [all.data, bench.pct, bench.demo])

  // 依次更新每只成分股：一只一只来，中间停一下，不并发
  const updateAll = async () => {
    const members = all.data?.members ?? []
    if (job || !members.length) return
    let ins = 0, skip = 0, failed = 0
    setDone('')
    for (let i = 0; i < members.length; i++) {
      setJob({ i: i + 1, n: members.length, name: members[i].name })
      try {
        const r = await api.intelFetch(members[i].code)
        ins += r.inserted; skip += r.skipped
        if (r.all_failed) failed++
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 429)) failed++
      }
      if (i < members.length - 1) await sleep(900)
    }
    setJob(null)
    setDone(`${members.length} 只更新完：新增 ${ins} 条，跳过 ${skip} 条（库里已有）${failed ? `，${failed} 只没抓到` : ''}。`)
    setVer((v) => v + 1)
  }

  if (all.error) return <ErrorView message={all.error.message} onRetry={all.reload} />
  if (!all.data) return <div className="sk" style={{ height: 420, marginTop: 18 }} />
  const members = (l2 ? sel.data : all.data)?.members
  const mock = all.data.source === 'mock'
  const withData = feedData?.members_with_data ?? 0

  return (
    <div>
      <div className="mhead">
        <div>
          <h1>传媒频道</h1>
          <span className="muted xs">申万一级行业「传媒」 · <span data-k="chengfen">示例成分 {all.data.members.length} 只</span></span>
        </div>
        <div className="avg"><span className="xs muted" data-k="avgMedia">成分等权平均{mock ? '（模拟）' : ''}</span><b className={`num ${dir(all.data.avg_change_pct)}`}>{pct(all.data.avg_change_pct)}</b></div>
      </div>

      <nav className="subnav">
        {SUBNAV.map(([id, label]) => (
          <button key={id} type="button" className={sub === id ? 'on' : ''}
            onClick={() => { setSub(id); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>{label}</button>
        ))}
      </nav>

      {/* 1. 成分涨跌，2. 档期日历：上下排，各占整行 */}
      <div className="grid" style={{ marginTop: 8 }}>
        <div className="card c12 anchor" id="m-members">
          <h2 className="ch"><span data-k="members">成分涨跌</span> <span className="more">颜色越深涨跌越大{mock ? ' · 模拟行情' : ''} · 点开在新标签页</span></h2>
          <div className="chips" style={{ margin: '14px 0' }}>
            {['', ...all.data.sub_industries].map((x) => (
              <button key={x || 'all'} type="button" className={`chip ${x === l2 ? 'on' : ''}`} onClick={() => setSp(x ? { l2: x } : {}, { replace: true })}>{x || '全部'}</button>
            ))}
          </div>
          {!members ? <div className="sk" style={{ height: 180 }} /> : members.length === 0 ? (
            <p className="muted" style={{ fontSize: 13 }}>示例数据暂时没有覆盖「{l2}」。</p>
          ) : (
            <div className="heatgrid">
              {members.map((m) => {
                const k = Math.min(88, 14 + Math.abs(m.change_pct) * 17)
                return (
                  <StockLink className="ht" key={m.code} code={m.code}
                    style={{ background: `color-mix(in srgb, ${m.change_pct >= 0 ? 'var(--up)' : 'var(--down)'} ${k}%, #fff)`, color: k > 50 ? '#fff' : 'var(--ink)' }}>
                    <span><b>{m.name}</b><small>{m.code}</small><small>{m.sw_l2}</small></span><span className="num">{pct(m.change_pct)}</span>
                  </StockLink>
                )
              })}
            </div>
          )}
        </div>
        <div className="card c12 anchor" id="m-cal">
          <h2 className="ch"><span data-k="cal">档期日历</span> <span className="more">档期边界是行业惯例的近似值</span></h2>
          <Calendar windows={all.data.calendar} />
          <CalendarInsight w={wins.data} news={feedData?.calendar_news ?? []} mock={mock} />
        </div>
      </div>

      {/* 3. 热点资讯 */}
      <div className="hot-head anchor" id="m-hot">
        <div>
          <h2 className="sec-h" style={{ margin: 0 }}>热点资讯</h2>
          <p className="sec-sub" style={{ margin: '6px 0 0' }}>每张卡片是一部作品或一家公司：把相关新闻归到一起。配图用的是报道自己的图片，报道没有图就不放。</p>
        </div>
        <div className="hot-act">
          <button type="button" className="btn grad" disabled={!!job} onClick={updateAll}>
            {job ? `正在更新 ${job.i}/${job.n} · ${job.name}` : '更新板块资讯'}
          </button>
          <span className="xs muted">{done || `已有 ${withData}/${all.data.members.length} 只抓过 · 点一次约 2–3 分钟，逐只抓取`}</span>
        </div>
      </div>
      {cards.length === 0 ? (
        <div className="card intel-empty" style={{ marginTop: 16 }}>
          <b>{feed.loading ? '正在读取…' : '还没有可以汇总的资讯'}</b>
          <p>点右上角「更新板块资讯」，会依次抓取 {all.data.members.length} 只成分股的公告、研报摘要和新闻，并在新闻里找作品名。也可以先去 <StockLink code="300413" style={{ color: 'var(--accent)' }}>芒果超媒</StockLink> 单独更新一只。</p>
        </div>
      ) : (
        <>
          <div className="hotgrid2">
            {cards.map((c) => (
              <article className="hc" key={c.key}>
                <div className="hc-top"><span className="k">{c.type}{c.work ? ` · 《${c.work}》` : ''}</span><span className="h num">热度 {c.heat}</span></div>
                <div className="hc-main">
                  <h3>{c.headline}</h3>
                  <Thumb src={c.image} className="hc-pic" />
                </div>
                <p className="hc-brief">{c.brief}</p>
                <div className="hc-mini">
                  <span><b className="num">{c.count}</b> 篇报道</span><span><b className="num">{c.sources}</b> 家来源</span><span className="num muted">{shortTime(c.latest_at)}</span>
                </div>
                <div className="hc-ft">
                  <StockLink className="stk" code={c.code}><b>{c.name}</b> {c.change_pct != null && <span className={`num ${dir(c.change_pct)}`}>{pct(c.change_pct)}</span>}{mock && <span className="xs muted"> 模拟</span>}</StockLink>
                  <button type="button" className="more-btn" onClick={() => setOpen(c)}>详情 →</button>
                </div>
              </article>
            ))}
          </div>
          {feedData && feedData.total_cards > cards.length && <p className="xs muted" style={{ marginTop: 10 }}>按热度显示前 {cards.length} 张，另有 {feedData.total_cards - cards.length} 张没有显示。</p>}
        </>
      )}

      {/* 4. 术语速查 */}
      <h2 className="sec-h anchor" id="m-gloss">术语速查</h2>
      <p className="sec-sub">每个词都配了真实发生过的例子，看看它在股价上是怎么体现的。</p>
      <div dangerouslySetInnerHTML={{ __html: GLOSS_HTML }} />
      <p className="gnote">术语里的案例是公开报道的真实事件。</p>

      {open && <StoryModal card={open} mock={mock} onClose={() => setOpen(null)} />}
    </div>
  )
}
