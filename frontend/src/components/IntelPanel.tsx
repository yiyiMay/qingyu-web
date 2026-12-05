import { useEffect, useRef, useState } from 'react'
import { ApiError, api } from '../api/client'
import type { IntelFetchResp, IntelFilter, IntelItem, IntelResp, IntelSourceStat } from '../api/types'
import { useRequest } from '../hooks/useRequest'
import { shortTime } from '../lib/format'

type View = 'clean' | 'raw' | 'diff'
const KIND_CLS: Record<string, string> = { news: 'n', notice: 'a', report: 'r' }
const FILTERS: [IntelFilter, string][] = [['all', '全部'], ['news', '新闻'], ['notice', '公告'], ['report', '研报摘要'], ['work', '作品相关']]

interface Props {
  /** 6 位股票代码，或任意关键词 */
  query: string
  isStock: boolean
  /** 页面上方的行情是不是模拟数据（是的话提醒一句：和真实资讯对不上是正常的） */
  mockQuote?: boolean
  /** 数据读到后通知页面（个股页用它显示名称、关联作品） */
  onData?: (d: IntelResp) => void
}

function SourceChip({ s }: { s: IntelSourceStat }) {
  const body = s.detail ? `，读了 ${s.detail} 篇正文` : ''
  return s.ok
    ? <span className="tag" data-tip={`抓回 ${s.fetched} 条，新增 ${s.inserted}，跳过 ${s.skipped}${body}${s.detail_failed ? `，${s.detail_failed} 篇正文没读到` : ''}`} data-title={s.label}>✓ {s.label} {s.fetched}{s.detail ? `（正文 ${s.detail} 篇）` : ''}</span>
    : <span className="tag bad" data-tip={s.error} data-title={`${s.label} 没抓到`}>✗ {s.label}：{s.error}</span>
}

function CleanRow({ it }: { it: IntelItem }) {
  const cls = KIND_CLS[it.kind]
  const sim = it.similar.map((x) => `${x.media}《${x.title}》`).join('；')
  return (
    <a className="nitem" href={it.url} target="_blank" rel="noreferrer">
      <span className={`src ${cls} no-ul`} data-k={`src_${cls}`}>{it.kind_label}</span>
      <div>
        <div className="t">{it.title}</div>
        {it.clean_content && <div className="sumline">{it.clean_content}</div>}
        <div className="m">
          <span className="num">{shortTime(it.published_at)}</span>
          <span>{it.media}</span>
          {it.work && <span className="wk no-ul" data-k="src_w">作品《{it.work}》</span>}
          {it.dup > 0 && <span className="dup" data-tip={`另外 ${it.dup} 个来源报道了同一件事，已合并成这一条：${sim}`} data-title="已合并相似">合并 {it.dup} 条相似</span>}
        </div>
      </div>
      <div className="heat"><span className="no-ul" data-k="heat">热度 {it.heat}</span><div className="hb"><i style={{ width: `${it.heat}%` }} /></div></div>
    </a>
  )
}

function RawRow({ it }: { it: IntelItem }) {
  const kept = it.status === 'kept'
  return (
    <div className={`nitem raw ${kept ? '' : 'junk'}`}>
      <span className={`src ${KIND_CLS[it.kind]}`}>{it.kind_label}</span>
      <div>
        <div className="t mono">{it.raw_title}</div>
        {it.raw_content && <div className="sumline mono">{it.raw_content}</div>}
        <div className="m"><span className="num">{it.published_at}</span><span>{it.media}</span></div>
      </div>
      <div className="heat">{kept ? <span>保留</span> : <span className="flag">{it.status_label}</span>}</div>
    </div>
  )
}

function DiffRow({ it }: { it: IntelItem }) {
  const kept = it.status === 'kept'
  return (
    <div className={`diffrow ${kept ? '' : 'junk'}`}>
      <div className="dcol">
        <em>原始</em>
        <div className="t mono">{it.raw_title}</div>
        <div className="mono dtxt">{it.raw_content || '（只抓了标题，没有读正文）'}</div>
      </div>
      <div className="dcol">
        <em>清洗后 {kept ? <span className="keep">保留</span> : <span className="flag">{it.status_label}</span>}</em>
        <div className="t">{it.title}</div>
        <div className="dtxt">{it.clean_content}</div>
        <div className="m"><span className={`src ${KIND_CLS[it.kind]}`}>{it.kind_label}</span><span className="num">{it.published_at}</span><span>{it.media}</span>{it.work && <span className="wk">作品《{it.work}》</span>}</div>
      </div>
    </div>
  )
}

/**
 * 资讯与公告：页面打开时只读本地数据库，点「更新资讯」才联网抓取。
 * 三种视图：清洗后（默认）、原始抓取、逐条对照。
 */
export default function IntelPanel({ query, isStock, mockQuote, onData }: Props) {
  const [source, setSource] = useState<IntelFilter>('all')
  const [sort, setSort] = useState<'time' | 'heat'>('time')
  const [view, setView] = useState<View>('clean')
  const [ver, setVer] = useState(0)
  const [busy, setBusy] = useState<'' | 'online' | 'offline'>('')
  const [result, setResult] = useState<IntelFetchResp | null>(null)
  const [err, setErr] = useState('')
  const apiView = view === 'clean' ? 'clean' : 'raw'

  useEffect(() => { setSource('all'); setSort('time'); setView('clean'); setResult(null); setErr('') }, [query])

  const req = useRequest(
    `intel:${query}:${source}:${sort}:${apiView}:${ver}`,
    (s) => api.intel(query, { source, sort, view: apiView }, { signal: s }),
  )
  // 切换筛选时先留着上一份数据，避免列表闪一下
  const keep = useRef<IntelResp | null>(null)
  if (req.data) keep.current = req.data
  const data = req.data ?? (keep.current?.query === query ? keep.current : null)
  const cb = useRef(onData)
  cb.current = onData
  useEffect(() => { if (req.data) cb.current?.(req.data) }, [req.data])

  const run = async (offline: boolean) => {
    if (busy) return
    setBusy(offline ? 'offline' : 'online'); setErr('')
    try {
      setResult(await api.intelFetch(query, offline))
      setVer((v) => v + 1)
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '抓取失败')
    } finally {
      setBusy('')
    }
  }

  const stats = result ?? data?.last_fetch ?? null
  const empty = !!data && data.total_raw === 0
  const works = data?.works ?? []
  const resolved = data?.resolved ?? []
  const canFetch = isStock || resolved.length > 0
  const filters = FILTERS.filter(([k]) => (k === 'work' ? isStock && data?.is_media : true))
  const sample = data?.has_sample && (empty || result?.all_failed || err)

  return (
    <div className="card intel">
      <h2 className="ch">
        资讯与公告
        <span className="more">{stats ? `上次更新 ${stats.at.slice(5, 16)}` : '还没抓过'} · 只在点按钮时联网</span>
      </h2>

      <div className="fetch-bar">
        <button type="button" className="btn grad no-ul" data-k="intelBtn" disabled={!!busy || !canFetch} onClick={() => run(false)}>
          {busy === 'online' ? '正在抓取，约 10–20 秒…' : '更新资讯'}
        </button>
        {stats && (
          <div className="fetch-res">
            <span>抓回 <b className="num">{stats.fetched}</b> 条</span>
            <span>新增 <b className="num">{stats.inserted}</b></span>
            <span>跳过 <b className="num">{stats.skipped}</b>（库里已有）</span>
            <span className="muted">用时 {stats.seconds} 秒</span>
            {result?.offline && <span className="tag mk">离线样本</span>}
          </div>
        )}
      </div>
      {stats && <div className="fetch-src">{stats.sources.map((s, i) => <SourceChip key={i} s={s} />)}</div>}
      {err && <p className="fetch-err">没抓成：{err}</p>}
      {result?.all_failed && <p className="fetch-err">这次所有来源都没抓到，下面显示的还是库里原来的数据。原因写在上面的 ✗ 后面。</p>}
      {sample && (
        <p className="xs muted" style={{ marginTop: 8 }}>
          连不上网时可以先看效果：
          <button type="button" className="linkbtn" disabled={!!busy} onClick={() => run(true)}>
            {busy === 'offline' ? '载入中…' : '载入 12-05 存下的真实样本'}
          </button>
          （同样走清洗、去重、入库）
        </p>
      )}

      {result?.note && <p className="fetch-err">{result.note}</p>}
      <p className="how">
        {!isStock ? (
          resolved.length ? <>「{query}」对应到 {resolved.map((r) => (r.via === 'work' ? `${r.name}（作品《${r.work}》）` : r.name)).join('、')}。点「更新资讯」会去抓{resolved.length > 1 ? '这些' : '这家'}公司的资讯，下面列出库里提到「{query}」的内容。</>
            : <>「{query}」对不上公司名或作品名，只在已经入库的资讯里查找，不联网。</>
        ) : data?.is_media ? (
          <><b>传媒股票</b>：抓公告、研报摘要和最新 20 条新闻，其中最新 12 条读正文（普通股票 6 条），在标题和正文里找作品名{works.length ? <>（{works.map((w) => `《${w.title}》`).join('')}）</> : null}，找到就打上标签。</>
        ) : <><b>普通股票</b>：抓公告、研报摘要和最新 20 条新闻，其中最新 6 条读正文。</>}
      </p>

      <div className="news-tools">
        <div className="chips">
          {filters.map(([k, label]) => (
            <button key={k} type="button" className={`chip ${source === k ? 'on' : ''}`} onClick={() => setSource(k)}>
              {label}{data ? ` ${data.counts[k] ?? 0}` : ''}
            </button>
          ))}
        </div>
        <div className={`seg ${view === 'clean' ? '' : 'off'}`}>
          <button type="button" className={sort === 'time' ? 'on' : ''} onClick={() => setSort('time')}>按时间</button>
          <button type="button" className={sort === 'heat' ? 'on' : ''} onClick={() => { setSort('heat'); setView('clean') }}>按热度</button>
        </div>
        <div className="seg no-ul" data-k="rawView">
          {(['clean', 'raw', 'diff'] as View[]).map((v) => (
            <button key={v} type="button" className={view === v ? 'on' : ''} onClick={() => setView(v)}>
              {v === 'clean' ? '清洗后' : v === 'raw' ? '原始抓取' : '对照'}
            </button>
          ))}
        </div>
      </div>

      {req.error && !data ? (
        <p className="fetch-err">读取失败：{req.error.message} <button type="button" className="linkbtn" onClick={req.reload}>重试</button></p>
      ) : !data ? (
        <div className="sk" style={{ height: 220, marginTop: 14 }} />
      ) : empty ? (
        <div className="intel-empty">
          <b>{isStock ? '还没抓过这只股票的资讯' : `库里还没有提到「${query}」的资讯`}</b>
          <p>{canFetch ? '点上面的「更新资讯」，会去东方财富抓公告、研报摘要和新闻，清洗、去重后存到本地。之后打开页面直接读本地数据，不再联网。' : '可以换成股票代码、公司名或作品名再试，或者先去个股页更新几只股票。'}</p>
        </div>
      ) : (
        <>
          <div className={`nlist ${req.loading ? 'dim' : ''}`}>
            {data.items.length === 0 && <p className="muted" style={{ padding: '18px 0' }}>这一类暂时没有内容。</p>}
            {data.view === 'clean' ? data.items.map((it) => <CleanRow key={it.id} it={it} />)
              : view === 'diff' ? data.items.map((it) => <DiffRow key={it.id} it={it} />)
                : data.items.map((it) => <RawRow key={it.id} it={it} />)}
          </div>
          <p className="xs muted clean-note">
            {isStock ? '库里原始' : '找到原始'} <b>{data.total_raw}</b> 条 → 清洗后 <b>{data.total_clean}</b> 条：合并相似 {data.dropped.merged} 条，剔除弱相关（大盘综述、资金榜这类只是顺带提到的）{data.dropped.weak} 条
            {data.dropped.ad + data.dropped.short > 0 ? `，广告和无信息标题 ${data.dropped.ad + data.dropped.short} 条` : ''}。
            {view !== 'clean' && '清洗还做了：去掉 HTML 标签、行情图和链接、&nbsp; 和全角空格、记者署名和"文章来源"这类固定噪声，统一时间格式，公告标题去掉公司名前缀。'}
          </p>
        </>
      )}

      <div className="guide">
        <b className="l">怎么读资讯</b>先看来源：<b>公告</b>是公司官方发布的，最可靠；<b>研报摘要</b>是券商分析师的观点，可以参考，但他们有自己的立场；<b>新闻</b>快，但常常只是转述。同一件事被很多来源报道（"合并 N 条相似"），说明它是当天的主要消息。
        {mockQuote && ' 页面上方的行情是模拟数据，这里的资讯是真实的，两边的涨跌对不上是正常的。'}
      </div>
    </div>
  )
}
