import { useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import type { IndexMeta, KLine, Quote } from '../types';
import {
  buildChartOption,
  buildOverlayData,
  OVERLAY_OPTIONS,
  type OverlayKey,
} from '../utils/chartOptions';
import { useEChart } from './useEChart';
import MinuteChart from './MinuteChart';
import type { MinuteSeries, RealtimeQuote } from '../data/RealtimeService';
import {
  changeToneClass,
  currencySymbol,
  formatPct,
  formatPrice,
  formatSigned,
  formatVolume,
} from '../utils/format';

export type ChartTab = 'day' | 'minute';

interface ChartPanelProps {
  meta: IndexMeta | null;
  kline: KLine[];
  quote: Quote | null;
  loading: boolean;
  activeOverlays: OverlayKey[];
  onToggleOverlay: (key: OverlayKey) => void;
  /** 当前选中标的的实时分时（分时 tab 使用） */
  minuteSeries?: MinuteSeries | null;
  /** 分时加载中 */
  minuteLoading?: boolean;
  /** 分时提示（如非交易时段 / 降级说明） */
  minuteHint?: string;
  /** 实时快照报价（优先于日K收盘价展示） */
  realtimeQuote?: RealtimeQuote | null;
}

/** 日K图：独立组件，保证 tab 切换时 ECharts 实例随容器正确创建/销毁 */
function DayChartView({
  option,
  hasData,
  loading,
}: {
  option: EChartsOption | null;
  hasData: boolean;
  loading: boolean;
}) {
  const containerRef = useEChart(option);
  return (
    <div className="relative min-h-[420px] flex-1">
      {loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-900/50">
          <span className="text-sm text-slate-400">加载中...</span>
        </div>
      )}
      {!loading && !hasData && (
        <div className="flex h-full min-h-[420px] items-center justify-center text-sm text-slate-500">
          暂无 K 线数据
        </div>
      )}
      <div
        ref={containerRef}
        data-testid="kline-chart"
        className="h-full min-h-[420px] w-full"
        style={{ visibility: hasData ? 'visible' : 'hidden' }}
      />
    </div>
  );
}

export default function ChartPanel({
  meta,
  kline,
  quote,
  loading,
  activeOverlays,
  onToggleOverlay,
  minuteSeries = null,
  minuteLoading = false,
  minuteHint,
  realtimeQuote = null,
}: ChartPanelProps) {
  const [tab, setTab] = useState<ChartTab>('day');

  const option = useMemo<EChartsOption | null>(() => {
    if (kline.length === 0) return null;
    const overlay = buildOverlayData(kline, activeOverlays);
    return buildChartOption(kline, overlay, activeOverlays);
  }, [kline, activeOverlays]);

  const last = kline.length > 0 ? kline[kline.length - 1] : null;
  const prev = kline.length > 1 ? kline[kline.length - 2] : null;
  const change = last && prev ? last.close - prev.close : quote?.change ?? null;
  const changePct = last ? last.changePct : quote?.changePct ?? null;
  const sym = currencySymbol(meta?.currency);

  // 头部行情：优先实时快照（盘中跳动），否则回退日K收盘 / 快照 quote
  const livePrice = realtimeQuote?.price ?? last?.close ?? quote?.price ?? null;
  const liveChange = realtimeQuote ? realtimeQuote.change : change;
  const liveChangePct = realtimeQuote ? realtimeQuote.changePct : changePct;
  const liveOpen = realtimeQuote ? realtimeQuote.open : last?.open;
  const liveHigh = realtimeQuote ? realtimeQuote.high : last?.high;
  const liveLow = realtimeQuote ? realtimeQuote.low : last?.low;
  const livePrevClose = realtimeQuote ? realtimeQuote.prevClose : prev ? prev.close : quote?.prevClose;
  const liveVolume = realtimeQuote ? realtimeQuote.volume : last?.volume;

  const minuteHintText =
    minuteHint ??
    (realtimeQuote && !realtimeQuote.isTrading ? '非交易时段，显示最近收盘数据' : undefined);

  return (
    <section className="flex min-h-0 flex-col rounded-2xl border border-slate-800 bg-slate-900/60">
      {/* 顶部：指数信息 + 指标切换 */}
      <header className="border-b border-slate-800 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            {meta ? (
              <>
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  <h1 className="text-lg font-semibold tracking-tight text-white">{meta.name}</h1>
                  <span className="font-mono text-xs text-slate-500">{meta.code}</span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                    {meta.currency}
                  </span>
                </div>
                {meta.description && (
                  <p className="mt-0.5 text-xs text-slate-500">{meta.description}</p>
                )}
              </>
            ) : (
              <h1 className="text-lg font-semibold text-slate-300">请选择指数</h1>
            )}
          </div>

          {livePrice !== null && (
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-3xl font-semibold tabular-nums tracking-tight text-white">
                {sym}
                {formatPrice(livePrice)}
              </span>
              <span
                className={`font-mono text-sm tabular-nums ${changeToneClass(liveChangePct)}`}
              >
                {formatSigned(liveChange)} ({formatPct(liveChangePct)})
              </span>
            </div>
          )}
        </div>

        {/* 关键行情字段 */}
        {livePrice !== null && (
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-slate-400">
            <span>
              今开 <span className="font-mono text-slate-200">{formatPrice(liveOpen)}</span>
            </span>
            <span>
              最高 <span className="font-mono text-up">{formatPrice(liveHigh)}</span>
            </span>
            <span>
              最低 <span className="font-mono text-down">{formatPrice(liveLow)}</span>
            </span>
            <span>
              昨收{' '}
              <span className="font-mono text-slate-200">{formatPrice(livePrevClose)}</span>
            </span>
            <span>
              成交量 <span className="font-mono text-slate-200">{formatVolume(liveVolume)}</span>
            </span>
            <span className="ml-auto text-slate-500">
              {realtimeQuote
                ? '实时快照'
                : `近 ${kline.length} 个交易日 · 截至 ${last?.date ?? '--'}`}
            </span>
          </div>
        )}

        {/* 日K / 分时 切换 */}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <div
            role="tablist"
            aria-label="图表周期"
            className="inline-flex rounded-lg border border-slate-700/70 bg-slate-900 p-0.5"
          >
            {(
              [
                { key: 'day', label: '日K' },
                { key: 'minute', label: '分时' },
              ] as const
            ).map((item) => {
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`chart-tab-${item.key}`}
                  onClick={() => setTab(item.key)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-sky-500/20 text-sky-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* 指标叠加切换（仅日K模式显示） */}
          {tab === 'day' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] text-slate-500">指标叠加</span>
              {OVERLAY_OPTIONS.map((item) => {
                const active = activeOverlays.includes(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    data-overlay={item.key}
                    aria-pressed={active}
                    onClick={() => onToggleOverlay(item.key)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                        : 'border-slate-700/70 bg-slate-900 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                    }`}
                  >
                    {item.label}
                    <span className="ml-1 text-[9px] uppercase opacity-60">{item.pane === 'main' ? '主图' : '副图'}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      {/* 图表主体 */}
      {tab === 'day' ? (
        <DayChartView option={option} hasData={kline.length > 0} loading={loading} />
      ) : (
        <div className="relative min-h-[420px] flex-1">
          <MinuteChart
            series={minuteSeries}
            market={meta?.market}
            loading={minuteLoading && !minuteSeries}
            hint={minuteHintText}
          />
        </div>
      )}
    </section>
  );
}
