import { useEffect, useSyncExternalStore } from 'react'

/* ---------------- 自选（localStorage，最多 20 只；读写失败时静默降级） ---------------- */
const WL_KEY = 'qingyu.watchlist'
const WL_MAX = 20
const WL_DEFAULT = ['300413', '300251', '300750', '600519']

function readList(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(WL_KEY) ?? 'null')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, WL_MAX) : WL_DEFAULT
  } catch {
    return WL_DEFAULT
  }
}

let list = readList()
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

export const watchlist = {
  subscribe: (f: () => void) => (subs.add(f), () => subs.delete(f)),
  get: () => list,
  toggle(code: string) {
    list = list.includes(code) ? list.filter((c) => c !== code) : [code, ...list].slice(0, WL_MAX)
    try { localStorage.setItem(WL_KEY, JSON.stringify(list)) } catch { /* 隐私模式等情况下不保存 */ }
    emit()
  },
}
export const useWatchlist = () => useSyncExternalStore(watchlist.subscribe, watchlist.get)
export const WL_LIMIT = WL_MAX
// 在别的标签页加入或移除自选后，这个标签页跟着更新
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => { if (e.key === WL_KEY) { list = readList(); emit() } })
}

/* ---------------- 涨跌配色：默认红涨绿跌，可切换为绿涨红跌 ---------------- */
const COLOR_KEY = 'qingyu.greenUp'
let greenUp = (() => { try { return localStorage.getItem(COLOR_KEY) === '1' } catch { return false } })()
const colorSubs = new Set<() => void>()

export const colorScheme = {
  subscribe: (f: () => void) => (colorSubs.add(f), () => colorSubs.delete(f)),
  get: () => greenUp,
  set(v: boolean) {
    greenUp = v
    try { localStorage.setItem(COLOR_KEY, v ? '1' : '0') } catch { /* ignore */ }
    colorSubs.forEach((f) => f())
  },
}

export function useGreenUp() {
  const v = useSyncExternalStore(colorScheme.subscribe, colorScheme.get)
  useEffect(() => { document.documentElement.classList.toggle('green-up', v) }, [v])
  return v
}

/* ---------------- 主题变化信号（系统深浅色 / 配色切换）：图表需要重新取色 ---------------- */
export function useThemeVersion() {
  const greenUpNow = useSyncExternalStore(colorScheme.subscribe, colorScheme.get)
  const dark = useSyncExternalStore(
    (f) => {
      const m = matchMedia('(prefers-color-scheme: dark)')
      m.addEventListener('change', f)
      return () => m.removeEventListener('change', f)
    },
    () => matchMedia('(prefers-color-scheme: dark)').matches,
  )
  return `${greenUpNow ? 'g' : 'r'}-${dark ? 'd' : 'l'}`
}

/** 把 CSS 变量解析成具体颜色（light-dark() 需要在元素上计算） */
export function resolveColor(cssVar: string, scope: Element = document.body): string {
  const probe = document.createElement('span')
  probe.style.color = `var(${cssVar})`
  probe.style.display = 'none'
  scope.appendChild(probe)
  const c = getComputedStyle(probe).color
  probe.remove()
  return c
}

/* ---------------- 解读模式：给新手用，打开后页面多出"怎么看"和虚线提示 ---------------- */
const EX_KEY = 'qingyu.explain'
let explain = (() => { try { return localStorage.getItem(EX_KEY) === '1' } catch { return false } })()
const exSubs = new Set<() => void>()
export const explainMode = {
  subscribe: (f: () => void) => (exSubs.add(f), () => exSubs.delete(f)),
  get: () => explain,
  set(v: boolean) {
    explain = v
    try { localStorage.setItem(EX_KEY, v ? '1' : '0') } catch { /* ignore */ }
    exSubs.forEach((f) => f())
  },
}
export function useExplain() {
  const v = useSyncExternalStore(explainMode.subscribe, explainMode.get)
  useEffect(() => { document.body.classList.toggle('explain', v) }, [v])
  return v
}

/* ---------------- 最近看过的股票：导航里的「个股」回到它 ---------------- */
const LAST_KEY = 'qingyu.lastStock'
export const lastStock = {
  get: () => { try { return localStorage.getItem(LAST_KEY) || '300413' } catch { return '300413' } },
  set: (code: string) => { try { localStorage.setItem(LAST_KEY, code) } catch { /* ignore */ } },
}
