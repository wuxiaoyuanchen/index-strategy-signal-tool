import type { EChartsOption } from 'echarts';
import type { IndicatorResult, KLine } from '../types';
import { calculateBollinger, calculateKDJ, calculateMA, calculateMACD, calculateRSI } from '../indicators';

/** 主图可叠加指标 */
export type MainOverlayKey = 'MA' | 'BOLL';
/** 副图可叠加指标 */
export type SubIndicatorKey = 'MACD' | 'RSI' | 'KDJ';
export type OverlayKey = MainOverlayKey | SubIndicatorKey;

export const OVERLAY_OPTIONS: { key: OverlayKey; label: string; pane: 'main' | 'sub' }[] = [
  { key: 'MA', label: 'MA 均线', pane: 'main' },
  { key: 'BOLL', label: '布林带', pane: 'main' },
  { key: 'MACD', label: 'MACD', pane: 'sub' },
  { key: 'RSI', label: 'RSI', pane: 'sub' },
  { key: 'KDJ', label: 'KDJ', pane: 'sub' },
];

export interface ChartOverlayData {
  MA?: { ma5: (number | null)[]; ma20: (number | null)[]; ma60: (number | null)[] };
  BOLL?: IndicatorResult;
  MACD?: IndicatorResult;
  RSI?: IndicatorResult;
  KDJ?: IndicatorResult;
}

const UP_COLOR = '#ef4444';
const DOWN_COLOR = '#22c55e';
const AXIS_LINE = '#1e293b';
const AXIS_LABEL = '#64748b';
const SPLIT_LINE = '#1e293b';

function toSeries(points: Array<{ value: number | null }> | undefined): (number | null)[] {
  if (!points) return [];
  return points.map((p) => (typeof p.value === 'number' && Number.isFinite(p.value) ? p.value : null));
}

/** 依据当前启用的叠加指标，计算图表所需的指标序列（纯函数，供 UI 与验收脚本共用） */
export function buildOverlayData(kline: KLine[], activeOverlays: OverlayKey[]): ChartOverlayData {
  const data: ChartOverlayData = {};
  const has = (key: OverlayKey) => activeOverlays.includes(key);

  if (has('MA')) {
    data.MA = {
      ma5: toSeries(calculateMA(kline, 5).values),
      ma20: toSeries(calculateMA(kline, 20).values),
      ma60: toSeries(calculateMA(kline, 60).values),
    };
  }
  if (has('BOLL')) data.BOLL = calculateBollinger(kline);
  if (has('MACD')) data.MACD = calculateMACD(kline);
  if (has('RSI')) data.RSI = calculateRSI(kline);
  if (has('KDJ')) data.KDJ = calculateKDJ(kline);
  return data;
}

interface GridLayout {
  top: number;
  height: number;
}

function computeGrids(subCount: number): { main: GridLayout; volume: GridLayout; subs: GridLayout[] } {
  const topMargin = 4;
  const bottomMargin = 2;
  const gap = 2.2;
  const usable = 100 - topMargin - bottomMargin - gap * (1 + subCount);
  const weights = { main: 4.6, volume: 1, sub: 1.7 };
  const totalWeight = weights.main + weights.volume + weights.sub * subCount;
  const unit = usable / totalWeight;

  let cursor = topMargin;
  const main = { top: cursor, height: unit * weights.main };
  cursor += main.height + gap;
  const volume = { top: cursor, height: unit * weights.volume };
  cursor += volume.height + gap;
  const subs: GridLayout[] = [];
  for (let i = 0; i < subCount; i += 1) {
    const g = { top: cursor, height: unit * weights.sub };
    subs.push(g);
    cursor += g.height + gap;
  }
  return { main, volume, subs };
}

/** 生成 ECharts 完整配置：K 线主图 + 成交量 + 按需叠加的指标副图 */
export function buildChartOption(
  kline: KLine[],
  overlay: ChartOverlayData,
  activeOverlays: OverlayKey[],
): EChartsOption {
  const dates = kline.map((bar) => bar.date);
  const candleData = kline.map((bar) => [bar.open, bar.close, bar.low, bar.high]);
  const volumeData = kline.map((bar, index) => ({
    value: bar.volume,
    itemStyle: {
      color: bar.close >= bar.open ? 'rgba(239,68,68,0.55)' : 'rgba(34,197,94,0.55)',
      borderColor: bar.close >= bar.open ? UP_COLOR : DOWN_COLOR,
      borderWidth: 0,
    },
    // 保留索引语义，供 tooltip 关联
    name: dates[index],
  }));

  const subOverlays = activeOverlays.filter((key): key is SubIndicatorKey =>
    key === 'MACD' || key === 'RSI' || key === 'KDJ',
  );
  const { main, volume, subs } = computeGrids(subOverlays.length);

  const gridList: Array<{ left: number; right: number; top: string; height: string }> = [
    { left: 12, right: 16, top: `${main.top}%`, height: `${main.height}%` },
    { left: 12, right: 16, top: `${volume.top}%`, height: `${volume.height}%` },
  ];
  const subGridIndex: Record<string, number> = {};
  subOverlays.forEach((key, i) => {
    subGridIndex[key] = i + 2;
    gridList.push({ left: 12, right: 16, top: `${subs[i].top}%`, height: `${subs[i].height}%` });
  });

  const xAxis: Array<Record<string, unknown>> = [
    {
      type: 'category',
      data: dates,
      gridIndex: 0,
      boundaryGap: true,
      axisLine: { lineStyle: { color: AXIS_LINE } },
      axisLabel: { color: AXIS_LABEL, fontSize: 10, hideOverlap: true },
      axisTick: { show: false },
      splitLine: { show: false },
    },
  ];
  const yAxis: Array<Record<string, unknown>> = [
    {
      type: 'value',
      gridIndex: 0,
      scale: true,
      axisLine: { show: false },
      axisLabel: { color: AXIS_LABEL, fontSize: 10 },
      splitLine: { lineStyle: { color: SPLIT_LINE, type: 'dashed' } },
    },
  ];

  // 成交量副图
  xAxis.push({
    type: 'category',
    data: dates,
    gridIndex: 1,
    boundaryGap: true,
    axisLine: { lineStyle: { color: AXIS_LINE } },
    axisLabel: { show: false },
    axisTick: { show: false },
  });
  yAxis.push({
    type: 'value',
    gridIndex: 1,
    splitNumber: 2,
    axisLine: { show: false },
    axisLabel: {
      color: AXIS_LABEL,
      fontSize: 9,
      formatter: (value: number) =>
        value >= 1e8 ? `${(value / 1e8).toFixed(1)}亿` : value >= 1e4 ? `${(value / 1e4).toFixed(0)}万` : `${value}`,
    },
    splitLine: { lineStyle: { color: SPLIT_LINE, type: 'dashed' } },
  });

  // 各副图指标共享的 xAxis / yAxis 配置
  subOverlays.forEach((key) => {
    const gridIndex = subGridIndex[key];
    xAxis.push({
      type: 'category',
      data: dates,
      gridIndex,
      boundaryGap: true,
      axisLine: { lineStyle: { color: AXIS_LINE } },
      axisLabel: { show: false },
      axisTick: { show: false },
    });
    yAxis.push({
      type: 'value',
      gridIndex,
      scale: key !== 'RSI',
      min: key === 'RSI' ? 0 : undefined,
      max: key === 'RSI' ? 100 : undefined,
      splitNumber: 2,
      axisLine: { show: false },
      axisLabel: { color: AXIS_LABEL, fontSize: 9 },
      splitLine: { lineStyle: { color: SPLIT_LINE, type: 'dashed' } },
    });
  });

  const series: Array<Record<string, unknown>> = [
    {
      name: 'K线',
      type: 'candlestick',
      xAxisIndex: 0,
      yAxisIndex: 0,
      data: candleData,
      itemStyle: {
        color: UP_COLOR,
        color0: DOWN_COLOR,
        borderColor: UP_COLOR,
        borderColor0: DOWN_COLOR,
      },
      barMaxWidth: 12,
    },
    {
      name: '成交量',
      type: 'bar',
      xAxisIndex: 1,
      yAxisIndex: 1,
      data: volumeData,
      barMaxWidth: 10,
    },
  ];

  if (overlay.MA) {
    const { ma5, ma20, ma60 } = overlay.MA;
    const maLines: Array<[string, (number | null)[], string]> = [
      ['MA5', ma5, '#f59e0b'],
      ['MA20', ma20, '#38bdf8'],
      ['MA60', ma60, '#a78bfa'],
    ];
    for (const [name, data, color] of maLines) {
      series.push({
        name,
        type: 'line',
        xAxisIndex: 0,
        yAxisIndex: 0,
        data,
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 1.2, color },
        itemStyle: { color },
        connectNulls: false,
      });
    }
  }

  if (overlay.BOLL) {
    const boll = overlay.BOLL;
    const bollLines: Array<[string, (number | null)[], string, boolean]> = [
      ['BOLL 上轨', toSeries(boll.series?.upper), '#f472b6', false],
      ['BOLL 中轨', toSeries(boll.series?.middle), '#94a3b8', true],
      ['BOLL 下轨', toSeries(boll.series?.lower), '#22d3ee', false],
    ];
    for (const [name, data, color, dashed] of bollLines) {
      series.push({
        name,
        type: 'line',
        xAxisIndex: 0,
        yAxisIndex: 0,
        data,
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 1.1, color, type: dashed ? 'dashed' : 'solid' },
        itemStyle: { color },
      });
    }
  }

  if (overlay.MACD) {
    const gridIndex = subGridIndex.MACD;
    const hist = toSeries(overlay.MACD.series?.hist);
    series.push(
      {
        name: 'MACD 柱',
        type: 'bar',
        xAxisIndex: gridIndex,
        yAxisIndex: gridIndex,
        data: hist.map((value) => ({
          value,
          itemStyle: {
            color: (value ?? 0) >= 0 ? 'rgba(239,68,68,0.7)' : 'rgba(34,197,94,0.7)',
          },
        })),
        barMaxWidth: 6,
      },
      {
        name: 'DIF',
        type: 'line',
        xAxisIndex: gridIndex,
        yAxisIndex: gridIndex,
        data: toSeries(overlay.MACD.series?.dif),
        showSymbol: false,
        lineStyle: { width: 1.2, color: '#f59e0b' },
        itemStyle: { color: '#f59e0b' },
      },
      {
        name: 'DEA',
        type: 'line',
        xAxisIndex: gridIndex,
        yAxisIndex: gridIndex,
        data: toSeries(overlay.MACD.series?.dea),
        showSymbol: false,
        lineStyle: { width: 1.2, color: '#38bdf8' },
        itemStyle: { color: '#38bdf8' },
      },
    );
  }

  if (overlay.RSI) {
    const gridIndex = subGridIndex.RSI;
    series.push({
      name: 'RSI',
      type: 'line',
      xAxisIndex: gridIndex,
      yAxisIndex: gridIndex,
      data: toSeries(overlay.RSI.values),
      showSymbol: false,
      lineStyle: { width: 1.4, color: '#a78bfa' },
      itemStyle: { color: '#a78bfa' },
      markLine: {
        silent: true,
        symbol: 'none',
        label: { color: AXIS_LABEL, fontSize: 9, position: 'insideEndTop' },
        lineStyle: { color: '#475569', type: 'dashed', width: 1 },
        data: [{ yAxis: 70 }, { yAxis: 30 }],
      },
    });
  }

  if (overlay.KDJ) {
    const gridIndex = subGridIndex.KDJ;
    const lines: Array<[string, (number | null)[], string]> = [
      ['K', toSeries(overlay.KDJ.series?.k), '#f59e0b'],
      ['D', toSeries(overlay.KDJ.series?.d), '#38bdf8'],
      ['J', toSeries(overlay.KDJ.series?.j), '#f472b6'],
    ];
    for (const [name, data, color] of lines) {
      series.push({
        name,
        type: 'line',
        xAxisIndex: gridIndex,
        yAxisIndex: gridIndex,
        data,
        showSymbol: false,
        lineStyle: { width: 1.2, color },
        itemStyle: { color },
      });
    }
  }

  const xAxes = xAxis.map((axis) => ({ ...axis }));
  const option: EChartsOption = {
    animation: false,
    backgroundColor: 'transparent',
    legend: {
      show: true,
      top: 0,
      left: 8,
      itemWidth: 14,
      itemHeight: 8,
      textStyle: { color: '#94a3b8', fontSize: 11 },
      data: series.filter((s) => s.type === 'line').map((s) => String(s.name)),
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross', lineStyle: { color: '#475569' }, crossStyle: { color: '#475569' } },
      backgroundColor: 'rgba(15,23,42,0.96)',
      borderColor: '#334155',
      textStyle: { color: '#e2e8f0', fontSize: 12 },
      confine: true,
    },
    axisPointer: { link: [{ xAxisIndex: 'all' }] },
    grid: gridList,
    xAxis: xAxes as EChartsOption['xAxis'],
    yAxis: yAxis as EChartsOption['yAxis'],
    series: series as EChartsOption['series'],
  };
  return option;
}
