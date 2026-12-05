import { rng } from '../lib/marketDemo'

/** 迷你走势（示意）：用确定性伪随机生成，方向和涨跌一致。不是真实走势，所以只在模拟数据时使用 */
export default function Sparkline({ seed, up, w = 90, h = 36 }: { seed: number; up: boolean; w?: number; h?: number }) {
  const r = rng(seed)
  const n = 30
  const pts: number[] = []
  let v = 50
  for (let i = 0; i < n; i++) { v += (r() - (up ? 0.42 : 0.58)) * 8; pts.push(v) }
  const mn = Math.min(...pts), mx = Math.max(...pts)
  const d = pts.map((p, i) => `${((i / (n - 1)) * w).toFixed(1)},${(h - 3 - ((p - mn) / (mx - mn || 1)) * (h - 6)).toFixed(1)}`).join(' ')
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline points={d} fill="none" style={{ stroke: up ? 'var(--up)' : 'var(--down)' }} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}
