import { useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { API_BASE } from '../api/client'
import { useWaking } from '../hooks/useRequest'
import { colorScheme, useGreenUp } from '../lib/settings'
import SearchBar from './SearchBar'

export default function Layout() {
  const searchRef = useRef<HTMLInputElement>(null)
  const waking = useWaking()
  const greenUp = useGreenUp()
  const loc = useLocation()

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
    <div className="app">
      <header className="gnav">
        <div className="in">
          <Link to="/" className="brand">晴雨</Link>
          <nav className="lk" aria-label="主导航">
            <NavLink to="/" end>市场</NavLink>
            <NavLink to="/sector/media">传媒频道</NavLink>
            <NavLink to="/about">关于</NavLink>
          </nav>
          <SearchBar ref={searchRef} />
        </div>
        {waking && (
          <div className="wake-bar" role="status">
            <span>正在唤醒服务…免费服务器休眠后首次访问约需 30–60 秒</span>
            <i />
          </div>
        )}
      </header>
      <main>
        <Outlet />
      </main>
      <footer className="foot">
        <div className="in">
          <span>晴雨 · 课程项目 · 本站内容不构成投资建议</span>
          <span>行情图表由 <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView</a> Lightweight Charts™ 提供</span>
          <button type="button" className="linkbtn" onClick={() => colorScheme.set(!greenUp)}>
            配色：{greenUp ? '绿涨红跌' : '红涨绿跌'}（点击切换）
          </button>
          <span className="muted">API：{API_BASE || '同源 /api'}</span>
        </div>
      </footer>
    </div>
  )
}
