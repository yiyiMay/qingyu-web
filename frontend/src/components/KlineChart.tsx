import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AreaSeries, CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries,
  createChart, createSeriesMarkers,
  type IChartApi, type ISeriesApi, type ISeriesMarkersPluginApi, type SeriesMarker, type Time,
} from 'lightweight-charts'
import type { Bar, MarketEvent } from '../api/types'
import { price, signed } from '../lib/format'
import { resolveColor, useThemeVersion } from '../lib/settings'

interface Props { bars: Bar[]; events: MarketEvent[] }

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
export default function KlineChart({ bars, events }: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const h = useRef<Handles | null>(null)
  const theme = useThemeVersion()
  const [hoverTime, setHoverTime] = useState<string | null>(null)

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
    h.current = { chart, band, candle, vol, ma5, ma20, markers }
    return () => {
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
  }, [bars, windows])

  // 顶部图例：默认显示最后一根，悬停时显示对应那天
  const idx = hoverTime ? bars.findIndex((b) => b.time === hoverTime) : bars.length - 1
  const cur = bars[idx]
  const prev = idx > 0 ? bars[idx - 1] : undefined
  const chg = cur && prev ? (cur.close / prev.close - 1) * 100 : 0
  const evHere = cur ? events.filter((e) => e.date === cur.time && e.type !== 'window') : []

  return (
    <div>
      <div className="ohlc" aria-live="off">
        {cur && (
          <>
            <b>{cur.time}</b>
            <span>开 {price(cur.open)}</span><span>高 {price(cur.high)}</span>
            <span>低 {price(cur.low)}</span><span>收 {price(cur.close)}</span>
            {prev && <span className={chg >= 0 ? 'up' : 'down'}>{signed(chg)}%</span>}
            {evHere.map((e) => <span key={e.title} className="ev-inline">● {e.title}</span>)}
          </>
        )}
      </div>
      <div className="chartbox" ref={boxRef} />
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
