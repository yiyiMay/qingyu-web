/** 迷你走势（示意）：用确定性伪随机生成，与涨跌方向一致地收尾 */
export default function Sparkline({ seed, up }: { seed: number; up: boolean }) {
  let s = seed
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const pts: number[] = []
  let v = 50
  for (let i = 0; i < 40; i++) {
    v += (rnd() - 0.5 + (up ? 0.07 : -0.07)) * 6
    pts.push(v)
  }
  const mn = Math.min(...pts), mx = Math.max(...pts)
  const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${((i / 39) * 100).toFixed(2)} ${(2 + ((mx - p) / (mx - mn || 1)) * 30).toFixed(2)}`).join('')
  const col = up ? 'var(--up)' : 'var(--down)'
  return (
    <svg className="spark" viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true">
      <path d={`${d}L100 34L0 34Z`} fill={col} opacity=".1" />
      <path d={d} fill="none" stroke={col} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
