import { Link } from 'react-router-dom'

/** 加载骨架：与详情页同形，避免内容出现时跳动 */
export function Skeleton() {
  return (
    <div className="page-pad" aria-busy="true" aria-label="加载中" style={{ paddingTop: 24 }}>
      <div className="sk" style={{ height: 16, width: '26%' }} />
      <div className="sk" style={{ height: 48, width: '44%', marginTop: 14 }} />
      <div className="sk-grid">
        <div className="sk" style={{ height: 360 }} />
        <div className="sk" style={{ height: 360 }} />
      </div>
    </div>
  )
}

const EXAMPLES = [['300413', '芒果超媒'], ['300251', '光线传媒'], ['600519', '贵州茅台']]

export function NotFound({ code, invalid }: { code: string; invalid?: boolean }) {
  return (
    <div className="stv">
      <div className="in">
        <h2>{invalid ? `「${code}」不是有效的股票代码` : `没有找到「${code}」`}</h2>
        <p className="muted">
          {invalid ? 'A 股股票代码是 6 位数字，例如 600519。' : '它不是沪深京 A 股的股票代码（B 股、基金等暂不支持）。'}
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
