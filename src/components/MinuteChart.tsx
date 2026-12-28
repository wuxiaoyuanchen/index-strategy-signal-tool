import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import type { Market } from '../types';
import type { MinuteSeries } from '../data/RealtimeService';
import { buildMinuteChartOption } from '../utils/minuteChartOptions';
import { useEChart } from './useEChart';

interface MinuteChartProps {
  series: MinuteSeries | null;
  market?: Market;
  loading?: boolean;
  /** 非交易时段 / 数据来源提示 */
  hint?: string;
}

/** 当日分时图：分时走势线（涨红跌绿填充）+ 均价线 + 昨收参考 + 成交量 */
export default function MinuteChart({ series, market, loading = false, hint }: MinuteChartProps) {
  const option = useMemo<EChartsOption | null>(
    () => buildMinuteChartOption(series, market),
    [series, market],
  );
  const containerRef = useEChart(option);
  const hasData = Boolean(series && series.points.length > 0);

  return (
    <div className="relative h-full min-h-[420px] w-full">
      {loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-900/50">
          <span className="text-sm text-slate-400">分时加载中...</span>
        </div>
      )}
      {!loading && !hasData && (
        <div className="flex h-full min-h-[420px] items-center justify-center text-sm text-slate-500">
          暂无分时数据
        </div>
      )}
      {hasData && (
        <div className="pointer-events-none absolute left-3 top-7 z-[5] flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-slate-500">
          <span>
            昨收 <span className="font-mono text-slate-300">{series!.prevClose.toFixed(2)}</span>
          </span>
          {series!.date && (
            <span>
              日期 <span className="font-mono text-slate-400">{series!.date}</span>
            </span>
          )}
          {hint && <span className="text-amber-400/80">{hint}</span>}
        </div>
      )}
      <div
        ref={containerRef}
        data-testid="minute-chart"
        className="h-full min-h-[420px] w-full"
        style={{ visibility: hasData ? 'visible' : 'hidden' }}
      />
    </div>
  );
}
