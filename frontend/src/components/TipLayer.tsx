import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getTip, type Tip } from '../lib/tips'

interface Shown { el: Element; tip: Tip; rich: boolean }

/**
 * 全站共用的悬停解释浮窗，只在打开「解读模式」时出现。任何元素加上 data-k="键名"（文案在 lib/tips.ts）
 * 或 data-tip="一句话" 就会在悬停时出现；data-now 可以覆盖「现在」那一段。
 */
export default function TipLayer() {
  const [shown, setShown] = useState<Shown | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cur: Element | null = null
    const find = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip],[data-k]') : null)
    const over = (e: MouseEvent) => {
      if (!document.body.classList.contains('explain')) return // 解读模式关着时不出浮窗
      const t = find(e)
      if (!t || t === cur) return
      cur = t
      const d = t.dataset
      const tip: Tip = d.k ? { ...getTip(d.k) } : { t: d.title, what: d.tip, use: d.use }
      if (d.now) tip.now = d.now
      if (tip.t || tip.what) setShown({ el: t, tip, rich: !!d.k })
    }
    const hide = () => { cur = null; setShown(null) }
    const out = (e: MouseEvent) => {
      const t = find(e)
      if (t && !(e.relatedTarget instanceof Node && t.contains(e.relatedTarget))) hide()
    }
    document.addEventListener('mouseover', over)
    document.addEventListener('mouseout', out)
    window.addEventListener('scroll', hide, { passive: true })
    return () => {
      document.removeEventListener('mouseover', over)
      document.removeEventListener('mouseout', out)
      window.removeEventListener('scroll', hide)
    }
  }, [])

  useLayoutEffect(() => {
    const el = box.current
    if (!el || !shown) return
    if (!shown.el.isConnected) { setShown(null); return }
    const r = shown.el.getBoundingClientRect()
    const tw = el.offsetWidth, th = el.offsetHeight
    const x = Math.max(12, Math.min(window.innerWidth - tw - 12, r.left + r.width / 2 - tw / 2))
    let y = r.top - th - 10
    if (y < 70) y = r.bottom + 10
    el.style.left = `${x}px`
    el.style.top = `${y}px`
  }, [shown])

  const tip = shown?.tip
  const multi = !!(tip?.use || tip?.now)
  // lib/tips.ts 里的文案是自己写的、带少量 <b> 标记；data-tip 来的内容一律当纯文本
  const text = (s: string) => (shown?.rich ? <span dangerouslySetInnerHTML={{ __html: s }} /> : s)
  return (
    <div className={`tip ${shown ? 'show' : ''}`} ref={box} role="tooltip">
      {tip?.t && <b>{tip.t}</b>}
      {tip?.what && (multi ? <div className="sec"><i>是什么</i>{text(tip.what)}</div> : <div>{text(tip.what)}</div>)}
      {tip?.use && <div className="sec"><i>有什么用</i>{text(tip.use)}</div>}
      {tip?.now && <div className="sec now"><i>现在</i>{tip.now}</div>}
    </div>
  )
}
