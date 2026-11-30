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

/** 搜索：代码前缀 / 名称 / 拼音首字母；150ms 防抖；↑↓ 选择，回车进入，Esc 关闭 */
const SearchBar = forwardRef<HTMLInputElement, Props>(function SearchBar({ size = 'nav', placeholder, autoFocus }, ref) {
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [items, setItems] = useState<SearchItem[]>([])
  const [open, setOpen] = useState(false)
  const [act, setAct] = useState(-1)
  const [hint, setHint] = useState('')
  const seq = useRef(0)

  useEffect(() => {
    const raw = q.trim()
    setAct(-1)
    if (!raw) { setItems([]); setHint(''); return }
    const my = ++seq.current
    const t = setTimeout(() => {
      api.search(raw).then(
        (r) => {
          if (my !== seq.current) return
          setItems(r)
          setHint(r.length ? '' : isCode(raw) ? `按回车查询 ${raw}` : '没有匹配。请输入 6 位代码、名称或拼音首字母')
        },
        () => { if (my === seq.current) { setItems([]); setHint('联想服务暂时不可用，可直接输入 6 位代码后回车') } },
      )
    }, 150)
    return () => clearTimeout(t)
  }, [q])

  const go = (code: string) => {
    setQ(''); setItems([]); setOpen(false)
    ;(document.activeElement as HTMLElement | null)?.blur()
    nav(`/s/${code}`)
  }

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && items.length) { e.preventDefault(); setOpen(true); setAct((a) => Math.min(items.length - 1, a + 1)) }
    else if (e.key === 'ArrowUp' && items.length) { e.preventDefault(); setAct((a) => Math.max(0, a - 1)) }
    else if (e.key === 'Escape') setOpen(false)
    else if (e.key === 'Enter') {
      e.preventDefault()
      const raw = q.trim()
      if (act >= 0 && items[act]) go(items[act].code)
      else if (isCode(raw)) go(raw)
      else if (raw && items.length) go(items[0].code)
      else if (raw) { setHint('请输入 6 位代码、名称或拼音首字母'); setOpen(true) }
    }
  }

  const showBox = open && q.trim() !== '' && (items.length > 0 || hint !== '')
  return (
    <div className={`srch ${size}`}>
      <input
        ref={ref}
        className="sin"
        type="text"
        inputMode="search"
        autoComplete="off"
        spellCheck={false}
        aria-label="搜索股票"
        aria-expanded={showBox}
        aria-autocomplete="list"
        placeholder={placeholder ?? '代码 / 名称 / 拼音'}
        autoFocus={autoFocus}
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKey}
      />
      {showBox && (
        <div className="sugg" role="listbox">
          {items.map((s, i) => (
            <button
              key={s.code}
              type="button"
              role="option"
              aria-selected={i === act}
              className={i === act ? 'on' : ''}
              onPointerDown={(e) => { e.preventDefault(); go(s.code) }}
            >
              <span><Hl text={s.name} q={q.trim()} /> <span className="muted"><Hl text={s.code} q={q.trim()} /></span> <span className="muted xs"><Hl text={s.pinyin} q={q.trim()} /></span></span>
              <span className="muted xs">{s.sw_l2}</span>
            </button>
          ))}
          {!items.length && <div className="hint">{hint}</div>}
        </div>
      )}
    </div>
  )
})
export default SearchBar
