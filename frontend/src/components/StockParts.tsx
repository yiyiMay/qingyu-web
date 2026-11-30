import type { Quote } from '../api/types'
import { dir, lots, pct, price, shortTs, signed, yuan } from '../lib/format'
import { PIPELINE } from '../lib/mediaDemo'
import { useWatchlist, watchlist } from '../lib/settings'

const SOURCE_LABEL: Record<string, string> = { mock: '模拟数据', akshare: 'AKShare' }

/** 行情头：名称、代码、现价（最大的字）、涨跌、时效与规则标签 */
export function PriceHeader({ q }: { q: Quote }) {
  const list = useWatchlist()
  const starred = list.includes(q.code)
  const d = dir(q.change)
  return (
    <>
      <div className="shead">
        <div>
          <h1 className="nm">{q.name}</h1>
          <div className="xs muted">{q.symbol} · {q.board} · {q.sw_l2}</div>
        </div>
        <div className={`px num ${d}`}>{price(q.price)}</div>
        <div className={`chg num ${d}`}>{signed(q.change)}　{pct(q.change_pct)}</div>
        <div className="meta">
          <span className="xs muted">{q.status === 'closed' ? '收盘' : q.status === 'suspended' ? '停牌' : '交易中'} · {shortTs(q.ts)}</span>
          <button type="button" className="star" aria-pressed={starred} onClick={() => watchlist.toggle(q.code)}>
            {starred ? '★ 已自选' : '☆ 加入自选'}
          </button>
        </div>
      </div>
      <div className="ctx">
        <span className="tag" title="单日涨跌幅限制">涨跌幅限制 ±{q.limit_pct}%</span>
        <span className="tag" title="当天买入的股票最早下一个交易日才能卖出">T+1</span>
        <span className="tag">申万 {q.sw_l1} / {q.sw_l2}</span>
        {q.tags.map((t) => <span className="tag" key={t}>{t}</span>)}
        <span className={`tag ${q.source === 'mock' ? 'mk' : 'b'}`}>{SOURCE_LABEL[q.source] ?? q.source}</span>
      </div>
    </>
  )
}

const TIPS: Record<string, string> = {
  换手率: '当天成交股数占流通股的比例，越高说明交易越活跃',
  振幅: '当天最高价与最低价之差，相对昨收的百分比',
  '市盈率 TTM': '股价 ÷ 最近四个季度每股收益；亏损公司不适用',
  成交量: '单位为手，1 手 = 100 股',
}

export function StatGrid({ q }: { q: Quote }) {
  const rows: [string, string, string?][] = [
    ['今开', price(q.open)], ['昨收', price(q.prev_close)],
    ['最高', price(q.high), 'up'], ['最低', price(q.low), 'down'],
    ['成交量', lots(q.volume)], ['成交额', yuan(q.amount)],
    ['换手率', q.turnover_rate.toFixed(2) + '%'], ['振幅', q.amplitude.toFixed(2) + '%'],
    ['市盈率 TTM', q.pe_ttm == null ? '亏损' : q.pe_ttm.toFixed(1)], ['总市值', yuan(q.market_cap)],
  ]
  return (
    <dl className="stats">
      {rows.map(([k, v, c]) => (
        <div key={k} title={TIPS[k]}>
          <dt>{k}</dt>
          <dd className={c}>{v}</dd>
        </div>
      ))}
    </dl>
  )
}

export function QingyuCard() {
  return (
    <div className="yc">
      <b>晴雨卡</b> <span className="muted">· v1.0 预留位</span>
      <div className="bar" aria-hidden="true">
        <i style={{ width: '44%', background: 'var(--up)' }} />
        <i style={{ width: '32%', background: 'var(--ink2)', opacity: 0.35 }} />
        <i style={{ width: '24%', background: 'var(--down)' }} />
      </div>
      <span className="muted">示意：未来 5 日跑赢沪深 300 的概率与把握程度。接入课程模型后启用。</span>
    </div>
  )
}

/** 行业模块插槽：传媒股显示内容管线；其他股票显示数据说明 */
export function IndustryModule({ q }: { q: Quote }) {
  if (q.sw_l1 !== '传媒') {
    return (
      <div className="lower">
        <div className="card">
          <h3 className="ch">数据说明</h3>
          <p className="muted small">K 线默认前复权；成交量单位为手（100 股），成交额与市值单位为元并自动换算为万 / 亿。当前数据来源：{SOURCE_LABEL[q.source] ?? q.source}，非真实报价。</p>
        </div>
        <div className="card">
          <h3 className="ch">资讯与公告</h3>
          <p className="muted small">v0.2 接入交易所公告原文链接。</p>
        </div>
      </div>
    )
  }
  const items = PIPELINE[q.code] ?? [{ status: '储备' as const, title: '暂无示例作品', note: '真实版本将按公告与备案聚合' }]
  return (
    <div className="lower">
      <div className="card pipe">
        <h3 className="ch">内容管线 <span className="muted xs">· 虚构示例，v0.2 接入真实片单</span></h3>
        {items.map((p) => (
          <div key={p.title}>
            <span className={`tag st ${p.status.startsWith('在') ? 'r' : p.status.startsWith('待') ? 'b' : ''}`}>{p.status}</span>
            <b>{p.title}</b>
            <span className="muted xs">{p.note}</span>
          </div>
        ))}
      </div>
      <div className="card">
        <h3 className="ch">票房 ≠ 收入</h3>
        <p className="muted small">影院、发行方、税费和专项资金分走之后，出品方按投资比例分配剩余部分，还要扣除制作成本与减值。单部作品的票房数字不能直接当作公司收入来读。</p>
      </div>
    </div>
  )
}
