import type { Bar, IntelResp, Quote } from '../api/types'
import { dir, lots, pct, price, shortTs, signed, times, yuan } from '../lib/format'
import { type Bench, benchText } from '../lib/benchmark'
import { explainMode, useWatchlist, watchlist } from '../lib/settings'
import type { Tip } from '../lib/tips'

const SOURCE_LABEL: Record<string, string> = { mock: '模拟数据', tencent: '腾讯行情', akshare: 'AKShare' }
const avg = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0)

/** 今天成交量是前 20 个交易日平均的几倍；数据不够时返回 null */
export function volumeRatio(bars: Bar[] | undefined) {
  if (!bars || bars.length < 6) return null
  const base = avg(bars.slice(-21, -1).map((b) => b.volume))
  return base > 0 ? bars[bars.length - 1].volume / base : null
}
const maOf = (bars: Bar[], n: number) => (bars.length >= n ? avg(bars.slice(-n).map((b) => b.close)) : null)

/** 行情头：名称、代码、现价、涨跌、状态、自选和解读按钮、规则标签 */
export function StockHero({ q }: { q: Quote }) {
  const starred = useWatchlist().includes(q.code)
  const d = dir(q.change) || 'flat'
  return (
    <div className="shero">
      <div className="shead">
        <div className="nm">
          <h1>{q.name}</h1>
          <div className="xs muted num"><span data-k="code">{q.code}.{q.exchange}</span> · <span data-k="board">{q.board}</span>{q.sw_l2 && ` · ${q.sw_l2}`}</div>
        </div>
        <div className={`px num ${d}`} data-k="price">{price(q.price)}</div>
        <div className={`chg num ${d}`}><span data-k="chgAmt">{signed(q.change)}</span>　<span data-k="chgPct">{pct(q.change_pct)}</span></div>
        <div className="act">
          <span className="xs muted" data-k="status">{q.status === 'closed' ? `收盘 · ${q.ts.slice(5, 10)}` : `${q.status === 'suspended' ? '停牌' : '交易中'} · ${shortTs(q.ts)}`}</span>
          <button className="btn line" type="button" aria-pressed={starred} onClick={() => watchlist.toggle(q.code)}>{starred ? '★ 已自选' : '☆ 加入自选'}</button>
          <button className="btn grad" type="button" onClick={() => explainMode.set(true)}>解读这只股票</button>
        </div>
      </div>
      <div className="ctx">
        <span className="tag" data-k="limit">涨跌幅限制 ±{q.limit_pct}%</span>
        <span className="tag" data-k="t1">T+1</span>
        {q.sw_l1 && <span className="tag" data-k="sw">申万 {q.sw_l1}{q.sw_l2 && ` / ${q.sw_l2}`}</span>}
        {q.tags.map((t) => <span className="tag" data-k="concept" key={t}>{t}</span>)}
        <span className={`tag ${q.source === 'mock' ? 'mk' : 'ac2'}`} data-k={q.source === 'mock' ? 'mock' : 'real'}>{SOURCE_LABEL[q.source] ?? q.source}</span>
      </div>
    </div>
  )
}

/** 解读模式下页面顶部的一句话：涨跌、和大盘比、成交量比平时如何 */
export function todayLine(q: Quote, bars: Bar[] | undefined, bench: Bench) {
  const up = q.change_pct > 0, flat = q.change_pct === 0
  const cmp = bench.pct == null ? '' : `${benchText(bench, pct)}，${q.change_pct > bench.pct ? '比大盘强' : '比大盘弱'}。`
  const vr = volumeRatio(bars)
  const vol = vr == null ? '' : vr >= 1.5 ? `成交量是近 20 日平均的 ${times(vr)}，关注它的人明显变多。` : vr <= 0.7 ? `成交量只有近 20 日平均的 ${times(vr)}，交易比平时冷清。` : '成交量和平时差不多。'
  return `${q.name}${flat ? '今天平盘' : `${up ? '涨' : '跌'} ${Math.abs(q.change_pct).toFixed(2)}%`}。${cmp}${vol}想知道原因，看下面的「资讯与公告」。`
}

/** K 线下面那段"这张图现在说明什么" */
export function klineReading(bars: Bar[]) {
  const recent = bars.slice(-20)
  const reds = recent.filter((b) => b.close >= b.open).length
  const m5 = maOf(bars, 5), m20 = maOf(bars, 20)
  const last = bars[bars.length - 1]
  const trend = m5 == null || m20 == null ? '' : m5 > m20 ? 'MA5 在 MA20 上方，短期比中期强' : 'MA5 在 MA20 下方，短期比中期弱'
  return `最近 ${recent.length} 个交易日里有 ${reds} 天收红；${trend}。最右边一根是 ${last.time.slice(5)}，${last.close >= last.open ? '红柱（当天涨）' : '绿柱（当天跌）'}。`
}

/** 按当前行情算出各个浮窗里「现在」那一段 */
export function stockTips(q: Quote, bars: Bar[] | undefined, bench: Bench): Record<string, Tip> {
  const vr = volumeRatio(bars)
  const m5 = bars ? maOf(bars, 5) : null, m20 = bars ? maOf(bars, 20) : null
  const openGap = (q.open / q.prev_close - 1) * 100
  const lot = price(q.price * 100)
  const o: Record<string, Tip> = {
    price: { now: `按这个价格买 1 手（100 股）大约要 ${lot} 元。昨天收盘是 ${price(q.prev_close)} 元。` },
    chgAmt: { now: `${price(q.price)} − ${price(q.prev_close)} = ${signed(q.change)} 元。持有 100 股，今天账面${q.change >= 0 ? '赚' : '亏'}约 ${price(Math.abs(q.change) * 100)} 元。` },
    chgPct: { now: bench.pct == null ? `${pct(q.change_pct)}。` : `${benchText(bench, pct)}，它 ${pct(q.change_pct)}，${Math.abs(q.change_pct - bench.pct) > 2 ? '差得比较多，多半是自己有消息，不只是跟着大盘。' : '和大盘差不多，主要是跟着大盘走。'}` },
    limit: { now: `${q.name} 在${q.board}，今天最多涨到 ${price(q.prev_close * (1 + q.limit_pct / 100))} 元，最多跌到 ${price(q.prev_close * (1 - q.limit_pct / 100))} 元。` },
    sw: { now: q.sw_l2 ? `${q.name} 属于「${q.sw_l1}」下面的「${q.sw_l2}」。` : `${q.name} 属于「${q.sw_l1}」。` },
    s_open: { now: `${price(q.open)} 元，比昨收${openGap >= 0 ? '高' : '低'} ${Math.abs(openGap).toFixed(1)}%，${Math.abs(openGap) < 0.3 ? '基本平开' : openGap > 0 ? '高开' : '低开'}。` },
    s_prev: { now: `${price(q.prev_close)} 元。` },
    s_high: { now: `${price(q.high)} 元，收盘 ${price(q.price)} 元${q.high - q.price <= (q.high - q.low) * 0.25 ? '离最高价很近' : '离最高价有一段距离'}。` },
    s_low: { now: `${price(q.low)} 元。` },
    s_amt: { now: `${yuan(q.amount)}元。` },
    s_turn: { now: `${q.turnover_rate.toFixed(2)}%，也就是每 100 股里有 ${q.turnover_rate.toFixed(1)} 股今天换了主人。` },
    s_amp: { now: `${q.amplitude.toFixed(2)}%，${q.amplitude >= 5 ? '当天波动偏大' : q.amplitude <= 2 ? '当天波动很小' : '当天波动中等'}。` },
    s_pe: { now: q.pe_ttm == null ? '公司最近四个季度是亏损的，没有市盈率。' : `${q.pe_ttm.toFixed(1)} 倍：按现在的利润，大约 ${Math.round(q.pe_ttm)} 年赚回股价。` },
    s_cap: { now: `${yuan(q.market_cap)}元。` },
  }
  if (vr != null) {
    o.s_vol = { now: `${lots(q.volume)}，大约是近 20 日平均的 ${times(vr)}。` }
    o.vol = { now: vr >= 1.5 ? '最右边的成交量柱明显比前面高，今天放量。' : vr <= 0.7 ? '最右边的成交量柱比前面矮，今天缩量。' : '今天的成交量和前些天差不多。' }
  }
  if (m5 != null) o.ma5 = { now: `MA5 约 ${price(m5)} 元，收盘 ${price(q.price)} 元在它${q.price >= m5 ? '上方，短期偏强' : '下方，短期偏弱'}。` }
  if (m20 != null) o.ma20 = { now: `MA20 约 ${price(m20)} 元，收盘在它${q.price >= m20 ? '上方' : '下方'}${m5 != null ? `；MA5 在 MA20 ${m5 >= m20 ? '上方' : '下方'}` : ''}。` }
  return o
}

/** 更多指标：10 项，每项都能悬停 */
export function StatList({ q }: { q: Quote }) {
  const rows: [string, string, string, string?, boolean?][] = [
    ['s_open', '今开', price(q.open)], ['s_prev', '昨收', price(q.prev_close)],
    ['s_high', '最高', price(q.high), 'up'], ['s_low', '最低', price(q.low), 'down'],
    ['s_vol', '成交量', lots(q.volume)], ['s_amt', '成交额', yuan(q.amount), '', true],
    ['s_turn', '换手率', q.turnover_rate.toFixed(2) + '%', '', true], ['s_amp', '振幅', q.amplitude.toFixed(2) + '%'],
    ['s_pe', '市盈率 TTM', q.pe_ttm == null ? '亏损' : q.pe_ttm.toFixed(1)], ['s_cap', '总市值', yuan(q.market_cap)],
  ]
  return (
    <div className="card">
      <h2 className="ch">更多指标</h2>
      <dl className="stats">
        {rows.map(([k, label, v, c, dot]) => (
          <div key={k}><dt data-k={k}>{label}{dot && <span className="hint-dot" />}</dt><dd className={c}>{v}</dd></div>
        ))}
      </dl>
    </div>
  )
}

export function QingyuCard() {
  return (
    <div className="card qy">
      <h2 className="ch"><span data-k="qy">晴雨卡</span> <span className="more">未来 5 日</span></h2>
      <div className="big"><b className="num">62%</b><span className="xs muted">跑赢沪深 300</span></div>
      <div className="pbar"><i style={{ width: '62%' }} /><em /></div>
      <div className="scale"><span>0</span><span>50%</span><span>100%</span></div>
      <div className="conf" data-k="conf"><span>把握程度 中</span><i className="on" /><i className="on" /><i className="on" /><i /><i /></div>
      <p className="xs muted" style={{ marginTop: 10 }}>示意 · 课程模型接入后启用</p>
    </div>
  )
}

/** 资讯旁边的侧栏：传媒股票列出关联作品和各自的报道数；其他股票给一段说明 */
export function IntelSide({ intel, isMedia }: { intel: IntelResp | null; isMedia: boolean }) {
  if (!isMedia) {
    return (
      <div className="card">
        <h2 className="ch">这些资讯从哪来</h2>
        <div className="pipe-item"><span className="st">新闻</span><div><b>东方财富个股资讯</b><span className="xs muted">最新 20 条标题，其中最新 6 条读正文</span></div></div>
        <div className="pipe-item"><span className="st">公告</span><div><b>交易所披露的公告列表</b><span className="xs muted">标题和分类，点开是原文</span></div></div>
        <div className="pipe-item"><span className="st">研报</span><div><b>券商个股研报列表</b><span className="xs muted">标题、机构、评级、盈利预测</span></div></div>
        <p className="xs muted" style={{ marginTop: 10 }}>传媒股票会多读几篇正文，并在里面找作品名。可以打开芒果超媒（300413）对比。</p>
      </div>
    )
  }
  const works = intel?.works ?? []
  return (
    <div className="card">
      <h2 className="ch">关联作品 <span className="more">传媒股票专有</span></h2>
      <div style={{ marginTop: 6 }}>
        {works.length === 0 && <p className="muted" style={{ fontSize: 13 }}>对应表里还没有这家公司的作品。在 backend/data/media_works.json 里加上就会生效。</p>}
        {works.map((w) => (
          <div className="pipe-item" key={w.title}>
            <span className={`st ${w.count ? 'live' : ''}`}>{w.type || '作品'}</span>
            <div><b>《{w.title}》</b><span className="xs muted">{w.count ? `库里有 ${w.count} 条提到它的报道` : '库里还没有提到它的报道'}</span></div>
          </div>
        ))}
      </div>
      <p className="xs muted" style={{ marginTop: 10 }}><span data-k="heatIncome">热度 ≠ 收入</span>：作品火了，要变成广告或会员收入才会进财报。作品清单在 backend/data/media_works.json，可以自己改。</p>
    </div>
  )
}
