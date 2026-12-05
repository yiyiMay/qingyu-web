import { DIST, rng } from '../lib/marketDemo'

/** 市场温度环形图（示意数据） */
export function Gauge({ value }: { value: number }) {
  const r = 62, C = 2 * Math.PI * r
  return (
    <svg viewBox="0 0 150 150" width="150" height="150" aria-hidden="true">
      <defs><linearGradient id="gg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1f6fff" /><stop offset="1" stopColor="#6cb6ff" /></linearGradient></defs>
      <circle cx="75" cy="75" r={r} fill="none" stroke="#eef0f6" strokeWidth="14" />
      <circle cx="75" cy="75" r={r} fill="none" stroke="url(#gg)" strokeWidth="14" strokeLinecap="round" strokeDasharray={`${C * value} ${C}`} transform="rotate(-90 75 75)" />
      <circle cx="75" cy="75" r={r - 16} fill="none" stroke="#eef0f6" strokeWidth="2" strokeDasharray="2 5" />
    </svg>
  )
}

/** 涨跌分布柱状图（示意数据）。mine: 第几组里有哪些自选股，解读模式下标出来 */
export function DistChart({ mine }: { mine: Record<number, string[]> }) {
  const mx = Math.max(...DIST.map((d) => d[1]))
  return (
    <div className="dist">
      {DIST.map(([label, v, s, title], i) => {
        const base = s > 0 ? 'var(--up)' : s < 0 ? 'var(--down)' : '#c7c8d2'
        const strength = s === 0 ? 100 : 35 + Math.abs(i - 6) * 10
        return (
          <div key={label} className="bar no-ul" data-tip={`${v.toLocaleString()} 只股票`} data-title={title}
            style={{ height: Math.max(4, (v / mx) * 150), background: `color-mix(in srgb, ${base} ${strength}%, #fff)` }}>
            <i>{v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}</i><span>{label}</span>
            {mine[i]?.length ? <b className="mine">▲{mine[i].map((n) => n.slice(0, 2)).join(' ')}</b> : null}
          </div>
        )
      })}
    </div>
  )
}

/** 两市成交额：今天对比昨天的累计曲线（示意数据） */
export function Turnover() {
  const n = 48, w = 320, h = 140, mx = 1.4
  const curve = (total: number, seed: number) => {
    const r = rng(seed); let acc = 0; const raw: number[] = []
    for (let i = 0; i < n; i++) { acc += 1.6 - Math.sin((i / (n - 1)) * Math.PI) * 0.9 + r() * 0.5; raw.push(acc) }
    return raw.map((v, i) => [(i / (n - 1)) * w, h - (((v / acc) * total) / mx) * (h - 10)] as [number, number])
  }
  const pa = curve(1.32, 7), pb = curve(1.18, 11)
  const line = (p: [number, number][]) => p.map((q) => q.map((x) => x.toFixed(1)).join(',')).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h + 12}`} style={{ width: '100%', height: 150, marginTop: 10 }} aria-hidden="true">
      <defs>
        <linearGradient id="tg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#1f6fff" /><stop offset="1" stopColor="#6cb6ff" /></linearGradient>
        <linearGradient id="ta" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4ba3ff" stopOpacity=".28" /><stop offset="1" stopColor="#4ba3ff" stopOpacity="0" /></linearGradient>
      </defs>
      <line x1="160" y1="0" x2="160" y2={h} stroke="#eef0f6" strokeDasharray="3 4" />
      <polygon points={`0,${h} ${line(pa)} ${w},${h}`} fill="url(#ta)" />
      <polyline points={line(pb)} fill="none" stroke="#c7c8d2" strokeWidth="2" strokeDasharray="4 4" />
      <polyline points={line(pa)} fill="none" stroke="url(#tg)" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx={pa[n - 1][0] - 3} cy={pa[n - 1][1]} r="5" fill="#fff" stroke="#4ba3ff" strokeWidth="2.5" />
      <text x="2" y={h + 8} fontSize="10" fill="#a1a1a6">9:30</text>
      <text x="150" y={h + 8} fontSize="10" fill="#a1a1a6">11:30/13:00</text>
      <text x="290" y={h + 8} fontSize="10" fill="#a1a1a6">15:00</text>
    </svg>
  )
}
