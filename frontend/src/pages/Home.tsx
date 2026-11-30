import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import SearchBar from '../components/SearchBar'
import Sparkline from '../components/Sparkline'
import { useRequest } from '../hooks/useRequest'
import { dir, pct, price } from '../lib/format'
import { DEMO_INDICES, HOT_CODES } from '../lib/mediaDemo'
import { useWatchlist } from '../lib/settings'
import { heatBg } from './Sector'

function QuoteRow({ code }: { code: string }) {
  const { data, error } = useRequest(`q:${code}`, (s) => api.quote(code, { signal: s }))
  return (
    <Link to={`/s/${code}`} className="rowlink">
      <span>{data?.name ?? code} <span className="muted">{code}</span></span>
      {data ? (
        <b className={dir(data.change)}>{price(data.price)} {pct(data.change_pct)}</b>
      ) : error ? (
        <span className="muted xs">暂无数据</span>
      ) : (
        <span className="sk" style={{ width: 90, height: 12 }} />
      )}
    </Link>
  )
}

export default function Home() {
  useEffect(() => { document.title = '晴雨 · A 股行情' }, [])
  const watch = useWatchlist()
  const sector = useRequest('sector:all', (s) => api.sector(undefined, { signal: s }))

  return (
    <div className="home">
      <section className="hm-hero">
        <h1>今天，看清一只股票。</h1>
        <p className="muted">输入代码、名称或拼音首字母</p>
        <SearchBar size="hero" placeholder="300251 / 光线传媒 / gxcm" autoFocus />
      </section>

      <section className="bento">
        {DEMO_INDICES.map((d, i) => (
          <div className="card idx" key={d.name}>
            <span className="muted">{d.name}</span>
            <b>{d.value}</b>
            <span className={dir(d.change)}>{pct(d.change)}</span>
            <Sparkline seed={(i + 3) * 977} up={d.change >= 0} />
          </div>
        ))}
      </section>

      <section className="bento">
        <div className="card span2">
          <h2 className="ch">我的自选</h2>
          {watch.length ? watch.map((c) => <QuoteRow key={c} code={c} />) : <p className="muted small">还没有自选。在个股页点"加入自选"。</p>}
        </div>
        <div className="card span2">
          <h2 className="ch">热门</h2>
          {HOT_CODES.map((c) => <QuoteRow key={c} code={c} />)}
        </div>
        <Link to="/sector/media" className="mtile span4">
          <div>
            <h2>传媒频道 · 放映厅</h2>
            <p>影视院线、数字媒体、游戏、广告营销、出版：作品、档期和股价放在同一张图上。</p>
            <span className="go">进入频道 ›</span>
          </div>
          <div className="minih" aria-hidden="true">
            {(sector.data?.members ?? Array.from({ length: 9 }, () => null)).map((m, i) => (
              <i key={m?.code ?? i} style={{ background: m ? heatBg(m.change_pct) : '#1c1c1e' }} />
            ))}
          </div>
        </Link>
      </section>
      <p className="mockflag">指数为示意数据；个股行情来自后端接口（当前为模拟数据）</p>
    </div>
  )
}
