import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

/** 加载骨架：与详情页同形，避免内容出现时跳动 */
export function Skeleton() {
  return (
    <div className="page-pad" aria-busy="true" aria-label="加载中">
      <div className="sk" style={{ height: 16, width: '26%' }} />
      <div className="sk" style={{ height: 48, width: '44%', marginTop: 14 }} />
      <div className="sk-grid">
        <div className="sk" style={{ height: 360 }} />
        <div className="sk" style={{ height: 360 }} />
      </div>
    </div>
  )
}

const EXAMPLES = [['300251', '光线传媒'], ['300413', '芒果超媒'], ['600519', '贵州茅台']]

export function NotFound({ code, invalid }: { code: string; invalid?: boolean }) {
  return (
    <div className="stv">
      <div className="in">
        <h2>{invalid ? `「${code}」不是有效的股票代码` : `没有找到「${code}」`}</h2>
        <p className="muted">
          {invalid ? 'A 股股票代码是 6 位数字，例如 600519。' : '这个代码不在当前数据的覆盖范围内（接口返回 404），不代表这只股票不存在。'}
        </p>
        <p>
          试试{' '}
          {EXAMPLES.map(([c, n], i) => (
            <span key={c}>{i > 0 && ' · '}<Link to={`/s/${c}`}>{c} {n}</Link></span>
          ))}
        </p>
      </div>
    </div>
  )
}

export function ErrorView({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="stv">
      <div className="in">
        <h2>行情数据暂时无法获取</h2>
        <p className="muted">{message}。页面没有显示旧数据，也没有改用演示数据。</p>
        <button type="button" className="btn" onClick={onRetry}>重试</button>
      </div>
    </div>
  )
}

/** 服务唤醒中：Render 免费实例休眠后首次请求约需 30–60 秒 */
export function Waking() {
  const [p, setP] = useState(5)
  useEffect(() => {
    const t = setInterval(() => setP((v) => Math.min(95, v + (95 - v) * 0.06)), 500)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="stv">
      <div className="in">
        <h2>正在唤醒服务…</h2>
        <div className="prog"><i style={{ width: `${p}%` }} /></div>
        <p className="muted small">免费服务器空闲 15 分钟后会休眠，首次访问需要等待约 30–60 秒，完成后自动显示。</p>
      </div>
    </div>
  )
}
