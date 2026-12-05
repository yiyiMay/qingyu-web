import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AreaSeries, CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries,
  createChart, createSeriesMarkers,
  type IChartApi, type ISeriesApi, type ISeriesMarkersPluginApi, type SeriesMarker, type Time,
} from 'lightweight-charts'
import type { Bar, MarketEvent } from '../api/types'
import { price, signed } from '../lib/format'
import { resolveColor, useThemeVersion } from '../lib/settings'

interface Props { bars: Bar[]; events: MarketEvent[]; unit?: '天' | '周' | '个月' }

interface Handles {
  chart: IChartApi
  band: ISeriesApi<'Area'>
  candle: ISeriesApi<'Candlestick'>
  vol: ISeriesApi<'Histogram'>
  ma5: ISeriesApi<'Line'>
  ma20: ISeriesApi<'Line'>
  markers: ISeriesMarkersPluginApi<Time>
}

function movingAverage(bars: Bar[], n: number) {
  const out: { time: Time; value: number }[] = []
  let sum = 0
  bars.forEach((b, i) => {
    sum += b.close
    if (i >= n) sum -= bars[i - n].close
    if (i >= n - 1) out.push({ time: b.time as Time, value: +(sum / n).toFixed(3) })
  })
  return out
}

/** K 线图：Lightweight Charts v5（蜡烛 + 成交量 + MA5/MA20 + 事件编号 + 档期色带） */
export default function KlineChart({ bars, events, unit = '天' }: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const h = useRef<Handles | null>(null)
  const theme = useThemeVersion()
  const placeRef = useRef<() => void>(() => {})
  const [hoverTime, setHoverTime] = useState<string | null>(null)
  // 解释热区的位置：最新价标签的纵坐标、右侧价格轴的宽度、底部时间轴的高度
  const [geo, setGeo] = useState<{ y: number | null; pw: number; th: number }>({ y: null, pw: 0, th: 0 })
  const lastClose = bars.length ? bars[bars.length - 1].close : null
  const lastRef = useRef(lastClose)
  lastRef.current = lastClose

  const points = useMemo(() => events.filter((e) => e.type !== 'window'), [events])
  const windows = useMemo(() => events.filter((e) => e.type === 'window' && e.end_date), [events])

  // 创建一次图表
  useEffect(() => {
    const el = boxRef.current!
    const chart = createChart(el, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, fontSize: 11, attributionLogo: true },
      grid: { vertLines: { visible: false } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.12, bottom: 0.28 } },
      timeScale: { borderVisible: false, rightOffset: 3, minBarSpacing: 2 },
      crosshair: { mode: CrosshairMode.Normal },
      localization: { locale: 'zh-CN', dateFormat: 'yyyy-MM-dd' },
      handleScroll: { vertTouchDrag: false },
    })
    const band = chart.addSeries(AreaSeries, {
      priceScaleId: 'band', lineVisible: false, lineWidth: 1, crosshairMarkerVisible: false,
      lastValueVisible: false, priceLineVisible: false,
      autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 1 } }),
    })
    chart.priceScale('band').applyOptions({ visible: false, scaleMargins: { top: 0, bottom: 0 } })
    const candle = chart.addSeries(CandlestickSeries, { borderVisible: false })
    const vol = chart.addSeries(HistogramSeries, {
      priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false,
    })
    chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } })
    const line = { lineWidth: 1 as const, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }
    const ma5 = chart.addSeries(LineSeries, { ...line, color: '#ff9f0a' })
    const ma20 = chart.addSeries(LineSeries, { ...line })
    const markers = createSeriesMarkers(candle, [])
    chart.subscribeCrosshairMove((p) => setHoverTime(p.time ? String(p.time) : null))
    const place = () => {
      const y = lastRef.current == null ? null : candle.priceToCoordinate(lastRef.current)
      setGeo({ y: y == null ? null : Number(y), pw: chart.priceScale('right').width(), th: chart.timeScale().height() })
    }
    chart.timeScale().subscribeVisibleLogicalRangeChange(place)
    const ro = new ResizeObserver(() => requestAnimationFrame(place))
    ro.observe(el)
    placeRef.current = place
    h.current = { chart, band, candle, vol, ma5, ma20, markers }
    return () => {
      ro.disconnect()
      placeRef.current = () => {}
      chart.remove()
      h.current = null
    }
  }, [])

  // 主题 / 配色变化：重新取色
  useEffect(() => {
    const x = h.current
    if (!x) return
    const scope = boxRef.current ?? document.body
    const up = resolveColor('--up', scope)
    const down = resolveColor('--down', scope)
    const ink2 = resolveColor('--ink2', scope)
    const line = resolveColor('--line', scope)
    const blue = resolveColor('--blue', scope)
    x.chart.applyOptions({
      layout: { textColor: ink2, fontFamily: getComputedStyle(document.body).fontFamily },
      grid: { horzLines: { color: line } },
      crosshair: { vertLine: { labelBackgroundColor: ink2 }, horzLine: { labelBackgroundColor: ink2 } },
    })
    x.candle.applyOptions({ upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, priceLineColor: ink2 })
    x.ma20.applyOptions({ color: blue })
    const tint = blue.replace('rgb(', 'rgba(').replace(')', ', 0.10)')
    x.band.applyOptions({ topColor: tint, bottomColor: tint })
    x.vol.setData(bars.map((b) => ({
      time: b.time as Time, value: b.volume,
      color: (b.close >= b.open ? up : down).replace('rgb(', 'rgba(').replace(')', ', 0.35)'),
    })))
    x.markers.setMarkers(points.map((e, i): SeriesMarker<Time> => ({
      time: e.date as Time, position: 'aboveBar', shape: 'circle', color: blue, text: String(i + 1), size: 1,
    })))
  }, [theme, bars, points])

  // 数据变化
  useEffect(() => {
    const x = h.current
    if (!x) return
    x.candle.setData(bars.map((b) => ({ time: b.time as Time, open: b.open, high: b.high, low: b.low, close: b.close })))
    x.ma5.setData(movingAverage(bars, 5))
    x.ma20.setData(movingAverage(bars, 20))
    x.band.setData(bars.map((b) => {
      const inWin = windows.some((w) => b.time >= w.date && b.time <= (w.end_date as string))
      return inWin ? { time: b.time as Time, value: 1 } : { time: b.time as Time }
    }))
    x.chart.timeScale().fitContent()
    const t1 = setTimeout(() => placeRef.current(), 60), t2 = setTimeout(() => placeRef.current(), 400) // 等图表排好版再量位置
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [bars, windows])

  // 顶部图例：默认显示最后一根，悬停时显示对应那天
  const idx = hoverTime ? bars.findIndex((b) => b.time === hoverTime) : bars.length - 1
  const cur = bars[idx]
  const prev = idx > 0 ? bars[idx - 1] : undefined
  const chg = cur && prev ? (cur.close / prev.close - 1) * 100 : 0
  const evHere = cur ? events.filter((e) => e.date === cur.time && e.type !== 'window') : []

  // 悬停解释里「现在」那一段：按当前这一根 K 线算
  const one = `这一${unit}`
  const gap = cur && prev ? (cur.open / prev.close - 1) * 100 : null
  const red = cur ? cur.close >= cur.open : true
  const hi = bars.length ? Math.max(...bars.map((b) => b.high)) : 0
  const lo = bars.length ? Math.min(...bars.map((b) => b.low)) : 0
  const pos = lastClose != null && hi > lo ? Math.round(((lastClose - lo) / (hi - lo)) * 100) : null
  const now = cur ? {
    date: `${cur.time}。${idx === bars.length - 1 ? '这是图上最右边、最新的一根。' : '这是你鼠标指着的那一根。'}`,
    open: `${price(cur.open)} 元${gap == null ? '' : `，比前一${unit}的收盘价 ${price(prev!.close)} ${Math.abs(gap) < 0.3 ? '差不多，基本平开' : gap > 0 ? `高 ${gap.toFixed(1)}%，高开` : `低 ${Math.abs(gap).toFixed(1)}%，低开`}`}。`,
    high: `${price(cur.high)} 元，比收盘价高 ${price(cur.high - cur.close)} 元。${cur.high - Math.max(cur.open, cur.close) > (cur.high - cur.low) * 0.4 ? '上面的细线比较长，说明冲高之后又被卖了回来。' : ''}`,
    low: `${price(cur.low)} 元，比收盘价低 ${price(cur.close - cur.low)} 元。${Math.min(cur.open, cur.close) - cur.low > (cur.high - cur.low) * 0.4 ? '下面的细线比较长，说明跌下去之后又被买了回来。' : ''}`,
    close: `${price(cur.close)} 元，比开盘价 ${price(cur.open)} ${red ? '高' : '低'}，所以${one}是${red ? '红' : '绿'}柱。${idx === bars.length - 1 ? '图上那条横着的灰色虚线标的就是这个价格。' : ''}`,
    chg: prev ? `${price(prev.close)} → ${price(cur.close)}，${chg >= 0 ? '涨' : '跌'}了 ${Math.abs(chg).toFixed(2)}%。` : '',
  } : null
  const lastNow = lastClose == null ? '' : `${price(lastClose)} 元。图上这 ${bars.length} 根 K 线里最高到过 ${price(hi)}、最低到过 ${price(lo)}${pos == null ? '' : `，现在在从低到高 ${pos}% 的位置${pos >= 70 ? '，偏高' : pos <= 30 ? '，偏低' : '，在中间'}`}。`

  return (
    <div>
      <div className="ohlc" aria-live="off">
        {cur && now && (
          <>
            <b data-k="k_date" data-now={now.date}>{cur.time}</b>
            <span data-k="k_open" data-now={now.open}>开 {price(cur.open)}</span><span data-k="k_high" data-now={now.high}>高 {price(cur.high)}</span>
            <span data-k="k_low" data-now={now.low}>低 {price(cur.low)}</span><span data-k="k_close" data-now={now.close}>收 {price(cur.close)}</span>
            {prev && <span className={chg >= 0 ? 'up' : 'down'} data-k="k_chg" data-now={now.chg}>{signed(chg)}%</span>}
            {evHere.map((e) => <span key={e.title} className="ev-inline">● {e.title}</span>)}
          </>
        )}
      </div>
      <div className="chartwrap">
        <div className="chartbox" ref={boxRef} />
        {/* 图表是画在画布上的，没法直接给刻度加悬停，所以在对应位置盖一层透明的热区 */}
        {geo.pw > 0 && <div className="kx axis-y no-ul" data-k="priceAxis" style={{ right: 0, top: 0, width: geo.pw, bottom: geo.th }} />}
        {geo.th > 0 && <div className="kx axis-x no-ul" data-k="timeAxis" style={{ left: 0, right: geo.pw, bottom: 0, height: geo.th }} />}
        {geo.y != null && geo.pw > 0 && <div className="kx last no-ul" data-k="lastLine" data-now={lastNow} style={{ right: 2, top: geo.y - 11, width: geo.pw - 4, height: 22 }} />}
      </div>
      {points.length > 0 && (
        <div className="evl">
          {points.map((e, i) => (
            <span key={e.date + e.title}><b>{i + 1}</b>{e.title} <span className="muted">{e.date.slice(5)}</span></span>
          ))}
          {windows.length > 0 && <span><i className="band-key" />{windows.map((w) => w.title).join('、')}</span>}
          <span className="muted">作品与事件为虚构示例</span>
        </div>
      )}
    </div>
  )
}
