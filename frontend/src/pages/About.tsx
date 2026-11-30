import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { API_BASE, api } from '../api/client'
import { useRequest } from '../hooks/useRequest'

export default function About() {
  useEffect(() => { document.title = '关于 · 晴雨' }, [])
  const health = useRequest('health', (s) => api.health({ signal: s }))
  return (
    <div className="prose">
      <h1>关于</h1>
      <p>晴雨是课程「多模态机器学习」期末项目「面向 A 股的市场分析系统」的 Web 工程：前端输入股票代码，后端接收并返回数据，前端展示。界面参考苹果官网的克制风格，传媒板块是项目特色频道。</p>
      <h2>数据来源与时效</h2>
      <p>当前后端数据源：<b>{health.data ? health.data.source : health.error ? '无法连接' : '检测中…'}</b>（API 地址 {API_BASE || '同源 /api'}，版本 {health.data?.version ?? '—'}）。默认数据为模拟数据，按固定随机种子生成，非真实报价；作品与事件为虚构示例。</p>
      <h2>开源署名</h2>
      <p>K 线图使用 TradingView 的 <a href="https://www.tradingview.com/lightweight-charts/" target="_blank" rel="noreferrer">Lightweight Charts™</a>（Apache 2.0），按许可要求注明 TradingView 为作者。</p>
      <h2>风险提示</h2>
      <p>本站仅用于课程学习与交互设计研究，不提供交易、开户或任何买卖建议，不构成投资建议。A 股交易规则以交易所最新发布为准。</p>
      <p><Link to="/">‹ 返回市场</Link></p>
    </div>
  )
}
