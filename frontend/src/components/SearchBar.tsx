import { forwardRef, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import type { SearchItem } from '../api/types'
import { isCode } from '../lib/format'

interface Props { size?: 'nav' | 'hero'; placeholder?: string; autoFocus?: boolean }

function Hl({ text, q }: { text: string; q: string }) {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1
  if (i < 0) return <>{text}</>
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>
}

/**
 * 搜索：代码 / 名称 / 拼音首字母 → 个股页（新标签页）；其他文字当关键词 → 资讯搜索页。
 * 150ms 防抖；↑↓ 选择，回车进入，Esc 关闭。
 */
const SearchBar = forwardRef<HTMLInputElement, Props>(function SearchBar({ size = 'nav', placeholder, autoFocus }, ref) {
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [items, setItems] = useState<SearchItem[]>([])
  const [open, setOpen] = useState(false)
  const [act, setAct] = useState(-1)
  const seq = useRef(0)
  const raw = q.trim()
  const asKeyword = raw !== '' && !/^\d+$/.test(raw) // 纯数字只当代码用

  useEffect(() => {
    setAct(-1)
    if (!raw) { setItems([]); return }
    const my = ++seq.current
    const t = setTimeout(() => {
      api.search(raw).then(
        (r) => { if (my === seq.current) setItems(r) },
        () => { if (my === seq.current) setItems([]) },
      )
    }, 150)
    return () => clearTimeout(t)
  }, [raw])

  const done = () => {
    setQ(''); setItems([]); setOpen(false)
    ;(document.activeElement as HTMLElement | null)?.blur()
  }
  // 个股在新标签页打开，方便同时看几只股票和传媒频道
  const goStock = (code: string) => { done(); window.open(`/s/${code}`, '_blank', 'noopener') }
  const goNews = (kw: string) => { done(); nav(`/news?q=${encodeURIComponent(kw)}`) }
  const rows = items.length + (asKeyword ? 1 : 0)

  const submit = () => {
    if (act >= 0 && act < items.length) goStock(items[act].code)
    else if (act === items.length && asKeyword) goNews(raw)
    else if (isCode(raw)) goStock(raw)
    else if (items.length) goStock(items[0].code)
    else if (asKeyword) goNews(raw)
    else setOpen(true)
  }
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && rows) { e.preventDefault(); setOpen(true); setAct((a) => Math.min(rows - 1, a + 1)) }
    else if (e.key === 'ArrowUp' && rows) { e.preventDefault(); setAct((a) => Math.max(0, a - 1)) }
    else if (e.key === 'Escape') setOpen(false)
    else if (e.key === 'Enter') { e.preventDefault(); submit() }
  }

  const hint = !raw ? '' : isCode(raw) && !items.length ? `按回车查看 ${raw}`
    : !rows ? 'A 股代码是 6 位数字；也可以输入名称、拼音首字母或关键词' : ''
  const showBox = open && raw !== '' && (rows > 0 || hint !== '')
  const input = (
    <input
      ref={ref} type="text" inputMode="search" autoComplete="off" spellCheck={false}
      aria-label="搜索股票或关键词" aria-expanded={showBox} aria-autocomplete="list"
      placeholder={placeholder ?? '代码 / 名称 / 拼音 / 关键词'} autoFocus={autoFocus}
      value={q} onChange={(e) => { setQ(e.target.value); setOpen(true) }}
      onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={onKey}
    />
  )
  return (
    <div className={`srch ${size === 'hero' ? 'big' : 'nav'}`}>
      {size === 'hero' ? (
        <div className="bigsearch"><span className="muted">⌕</span>{input}<button type="button" className="go" aria-label="搜索" onClick={submit}>→</button></div>
      ) : (
        <label className="nav-search"><span>⌕</span>{input}<kbd>/</kbd></label>
      )}
      {showBox && (
        <div className="sugg" role="listbox">
          {items.map((s, i) => (
            <button key={s.code} type="button" role="option" aria-selected={i === act} className={i === act ? 'on' : ''}
              onPointerDown={(e) => { e.preventDefault(); goStock(s.code) }}>
              <span><Hl text={s.name} q={raw} /> <span className="muted num"><Hl text={s.code} q={raw} /></span> <span className="muted xs"><Hl text={s.pinyin} q={raw} /></span></span>
              <span className="muted xs">{s.sw_l2}</span>
            </button>
          ))}
          {asKeyword && (
            <button type="button" role="option" aria-selected={act === items.length} className={act === items.length ? 'on' : ''}
              onPointerDown={(e) => { e.preventDefault(); goNews(raw) }}>
              <span>搜「{raw}」相关资讯</span><span className="muted xs">关键词 →</span>
            </button>
          )}
          {hint && <div className="hint">{hint}</div>}
        </div>
      )}
    </div>
  )
})
export default SearchBar
