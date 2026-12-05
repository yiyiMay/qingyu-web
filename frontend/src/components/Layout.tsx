import { useEffect, useRef } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { colorScheme, explainMode, lastStock, useExplain, useGreenUp } from '../lib/settings'
import SearchBar from './SearchBar'
import { MediaLink, WatchLink } from './StockLink'
import TipLayer from './TipLayer'

export default function Layout() {
  const searchRef = useRef<HTMLInputElement>(null)
  const greenUp = useGreenUp()
  const explain = useExplain()
  const loc = useLocation()
  const page = loc.pathname.startsWith('/s/') ? 'stock' : loc.pathname.startsWith('/sector') ? 'media' : loc.pathname.startsWith('/watch') ? 'watch' : loc.pathname === '/' ? 'home' : ''

  // "/" 或 ⌘K / Ctrl+K 聚焦搜索
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable
      if ((e.key === '/' && !typing) || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey))) {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])

  return (
    <>
      <header className="nav">
        <div className="nav-in">
          <Link className="brand" to="/"><span className="logo" />晴雨</Link>
          <nav className="tabs" aria-label="主导航">
            <Link to="/" className={page === 'home' ? 'on' : ''}>市场</Link>
            <Link to={`/s/${lastStock.get()}`} className={page === 'stock' ? 'on' : ''}>个股</Link>
            {page === 'media' ? <Link to="/sector/media" className="on">传媒频道</Link> : <MediaLink>传媒频道</MediaLink>}
            {page === 'watch' ? <Link to="/watch" className="on">我的自选</Link> : <WatchLink>我的自选</WatchLink>}
          </nav>
          <SearchBar ref={searchRef} />
          <button type="button" className="explain-sw no-ul" aria-pressed={explain} data-k="explainSw" onClick={() => explainMode.set(!explain)}>
            <span className="knob">{explain ? '开' : '关'}</span><span className="lbl">解读模式</span>
          </button>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <footer className="foot">
        <span>晴雨 · 课程项目 · 本站内容不构成投资建议</span>
        <span>行情来自腾讯行情公开接口（取不到时用模拟数据并标注）；资讯与公告来自东方财富</span>
        <button type="button" onClick={() => colorScheme.set(!greenUp)}>配色：{greenUp ? '绿涨红跌' : '红涨绿跌'}（点击切换）</button>
        <span>K 线图由 <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView</a> Lightweight Charts™ 提供</span>
      </footer>
      <TipLayer />
    </>
  )
}
