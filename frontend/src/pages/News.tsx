import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import IntelPanel from '../components/IntelPanel'
import StockLink from '../components/StockLink'
import { isCode } from '../lib/format'

/** 关键词资讯：作业要求"输入股票代码或关键词"，代码走个股页，关键词走这里 */
export default function News() {
  const [sp] = useSearchParams()
  const q = (sp.get('q') ?? '').trim().slice(0, 30)
  useEffect(() => { document.title = q ? `${q} · 资讯搜索 · 晴雨` : '资讯搜索 · 晴雨' }, [q])
  return (
    <div>
      <div className="crumb"><Link to="/">‹ 市场</Link><span>/ 资讯搜索</span></div>
      <div className="mhead" style={{ marginTop: 0 }}>
        <div>
          <h1 style={{ fontSize: 32 }}>{q ? `「${q}」` : '资讯搜索'}</h1>
          <span className="muted xs">公司名和作品名会对应到股票去抓取；其他关键词在已入库的资讯里查找</span>
        </div>
      </div>
      {!q ? <p className="muted">在上方搜索框输入公司名、作品名或其他关键词，比如"后会友期""茅台""短剧"。</p>
        : isCode(q) ? <p className="muted">这是股票代码，去 <StockLink code={q} style={{ color: 'var(--accent)' }}>个股页</StockLink> 看更合适。</p>
          : <IntelPanel query={q} isStock={false} />}
    </div>
  )
}
