import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import Home from './pages/Home'
import Media from './pages/Media'
import News from './pages/News'
import Stock from './pages/Stock'
import Watch from './pages/Watch'
import './styles/v3.css'
import './styles/extra.css'

function RouteNotFound() {
  return (
    <div className="stv">
      <div className="in">
        <h2>这个页面不存在</h2>
        <p className="muted">地址可能输错了。个股页的地址形如 /s/600519。</p>
        <Link to="/">返回市场</Link>
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="s/:code" element={<Stock />} />
          <Route path="sector/media" element={<Media />} />
          <Route path="news" element={<News />} />
          <Route path="watch" element={<Watch />} />
          <Route path="*" element={<RouteNotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
