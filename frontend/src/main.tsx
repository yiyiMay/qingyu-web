import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import About from './pages/About'
import Home from './pages/Home'
import Sector from './pages/Sector'
import Stock from './pages/Stock'
import './styles/tokens.css'
import './styles/app.css'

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
          <Route path="sector/media" element={<Sector />} />
          <Route path="about" element={<About />} />
          <Route path="*" element={<RouteNotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
