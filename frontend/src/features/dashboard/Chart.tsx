import { BarChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import * as echarts from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { formatNumber } from '@/lib/format'
import { useTheme } from '@/lib/theme'

echarts.use([BarChart, GridComponent, TooltipComponent, CanvasRenderer])

export default function WeekChart({ labels: labelList, values: valueList, ariaLabel }: { labels: string[]; values: number[]; ariaLabel: string }) {
  // Keyed by content, so that a parent re-render does not rebuild the chart.
  const data = JSON.stringify([labelList, valueList])
  const [labels, values] = useMemo(() => JSON.parse(data) as [string[], number[]], [data])
  const ref = useRef<HTMLDivElement>(null)
  const { resolved } = useTheme()
  const lang = useTranslation().i18n.language
  useEffect(() => {
    if (!ref.current) return
    const chart = echarts.init(ref.current)
    const fg = resolved === 'dark' ? '#9bb0c8' : '#526580'
    chart.setOption({
      animation: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      grid: { left: 28, right: 8, top: 12, bottom: 24 },
      tooltip: { trigger: 'axis', valueFormatter: (v: unknown) => formatNumber(Number(v), lang) },
      xAxis: { type: 'category', data: labels, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: fg } },
      yAxis: { type: 'value', minInterval: 1, axisLabel: { color: fg, formatter: (v: number) => formatNumber(v, lang) }, splitLine: { lineStyle: { color: resolved === 'dark' ? '#22406a' : '#d6e2ec' } } },
      series: [{ type: 'bar', data: values, barMaxWidth: 34, itemStyle: { borderRadius: [6, 6, 0, 0], color: resolved === 'dark' ? '#2dd4bf' : '#0d9488' } }],
    })
    const ro = new ResizeObserver(() => chart.resize())
    ro.observe(ref.current)
    return () => { ro.disconnect(); chart.dispose() }
  }, [labels, values, resolved, lang])
  return <div ref={ref} role="img" aria-label={ariaLabel} className="h-56 w-full" />
}
