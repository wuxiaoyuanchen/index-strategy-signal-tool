import type { EChartsOption } from 'echarts';
import type { MinuteSeries } from '../data/RealtimeService';
import type { Market } from '../types';

const UP_COLOR = '#ef4444';
const DOWN_COLOR = '#22c55e';
const AVG_COLOR = '#f59e0b';
const AXIS_LINE = '#1e293b';
const AXIS_LABEL = '#64748b';
const SPLIT_LINE = '#1e293b';

/** A股分时槽位：0930–1130 + 1301–1500，共 241 个（午休 1130→1301 断档，不补点） */
export function buildCnMinuteSlots(): string[] {
  const slots: string[] = [];
  const pushRange = (startMin: number, endMin: number) => {
    for (let m = startMin; m <= endMin; m += 1) {
      const hh = String(Math.floor(m / 60)).padStart(2, '0');
      const mm = String(m % 60).padStart(2, '0');
      slots.push(`${hh}${mm}`);
    }
  };
  pushRange(9 * 60 + 30, 11 * 60 + 30);
  pushRange(13 * 60 + 1, 15 * 60);
  return slots;
}

const CN_SLOTS = buildCnMinuteSlots();

function isCnSymbol(code: string, symbol: string): boolean {
  return /^(sh|sz)\d{6}$/i.test(symbol) || /^\d{6}\.(SH|SZ)$/i.test(code);
}

export function formatMinuteTimeLabel(time: string): string {
  if (!/^\d{4}$/.test(time)) return time;
  return `${time.slice(0, 2)}:${time.slice(2, 4)}`;
}

/**
 * 生成分时图 ECharts 配置：
 * - 当日分时走势线（visualMap 按昨收分段：以上红 / 以下绿，面积填充同色）
 * - 均价线（累计成交额/累计成交量）
 * - 昨收参考虚线
 * - 成交量副图（较上一分钟涨红跌绿）
 */
export function buildMinuteChartOption(
  series: MinuteSeries | null,
  market?: Market,
): EChartsOption | null {
  if (!series || series.points.length === 0) return null;
  const { points, prevClose } = series;
  const useCnSlots = market === 'CN' || (market === undefined && isCnSymbol(series.code, series.symbol));

  let categories: string[];
  let priceData: (number | null)[];
  let avgData: (number | null)[];
  let volumeData: Array<{ value: number; itemStyle: { color: string } }>;

  if (useCnSlots) {
    const indexByTime = new Map<string, number>();
    CN_SLOTS.forEach((t, i) => indexByTime.set(t, i));
    categories = CN_SLOTS;
    priceData = new Array<number | null>(CN_SLOTS.length).fill(null);
    avgData = new Array<number | null>(CN_SLOTS.length).fill(null);
    const vol = new Array<number>(CN_SLOTS.length).fill(0);
    points.forEach((p) => {
      const idx = indexByTime.get(p.time);
      if (idx === undefined) return;
      priceData[idx] = p.price;
      avgData[idx] = p.avg;
      vol[idx] = p.volume;
    });
    volumeData = vol.map((v, i) => {
      const prev = i > 0 ? priceData[i - 1] ?? prevClose : prevClose;
      const price = priceData[i] ?? prev;
      return {
        value: v,
        itemStyle: { color: price >= prev ? 'rgba(239,68,68,0.55)' : 'rgba(34,197,94,0.55)' },
      };
    });
  } else {
    categories = points.map((p) => p.time);
    priceData = points.map((p) => p.price);
    avgData = points.map((p) => p.avg);
    volumeData = points.map((p, i) => {
      const prev = i > 0 ? points[i - 1].price : prevClose;
      return {
        value: p.volume,
        itemStyle: {
          color: p.price >= prev ? 'rgba(239,68,68,0.55)' : 'rgba(34,197,94,0.55)',
        },
      };
    });
  }

  // 仅 1 个点（如美股非交易时段仅返回 16:00 一根）时展示点标记，否则折线不可见
  const sparse = points.length <= 2;

  // 涨跌对称：以昨收为中轴，取最大偏离幅度
  const validPrices = points.map((p) => p.price);
  const maxDev = Math.max(
    prevClose * 0.002,
    ...validPrices.map((v) => Math.abs(v - prevClose)),
  );
  const yMin = Number((prevClose - maxDev * 1.08).toFixed(3));
  const yMax = Number((prevClose + maxDev * 1.08).toFixed(3));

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
      data: ['分时', '均价'],
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross', lineStyle: { color: '#475569' }, crossStyle: { color: '#475569' } },
      backgroundColor: 'rgba(15,23,42,0.96)',
      borderColor: '#334155',
      textStyle: { color: '#e2e8f0', fontSize: 12 },
      confine: true,
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params : [params];
        const first = list[0] as { axisValue?: string; dataIndex?: number };
        const idx = first?.dataIndex ?? -1;
        const time = first?.axisValue ?? '';
        const price = idx >= 0 ? priceData[idx] : null;
        const avg = idx >= 0 ? avgData[idx] : null;
        const pct = price && prevClose ? ((price - prevClose) / prevClose) * 100 : null;
        const tone = price && prevClose ? (price >= prevClose ? UP_COLOR : DOWN_COLOR) : '#94a3b8';
        return [
          `<div style="font-size:11px;color:#94a3b8">${formatMinuteTimeLabel(String(time))}</div>`,
          price !== null
            ? `<div style="font-family:monospace">价格 <span style="color:${tone}">${price.toFixed(2)}</span>${
                pct !== null ? ` (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)` : ''
              }</div>`
            : '',
          avg !== null ? `<div style="font-family:monospace">均价 <span style="color:${AVG_COLOR}">${avg.toFixed(3)}</span></div>` : '',
        ].join('');
      },
    },
    axisPointer: { link: [{ xAxisIndex: 'all' }] },
    grid: [
      { left: 12, right: 16, top: '8%', height: '56%' },
      { left: 12, right: 16, top: '68%', height: '20%' },
    ],
    // ⚠️ pieces 必须显式给出有限边界：ECharts 5.6 对无界区间（-Infinity/Infinity）的
    // line visualMap 会在 getVisualGradient 中抛 TypeError（colorStopsInRange 为空）
    visualMap: {
      show: false,
      type: 'piecewise',
      seriesIndex: 0,
      dimension: 1,
      pieces: [
        { gte: yMin, lte: prevClose, color: DOWN_COLOR },
        { gt: prevClose, lte: yMax, color: UP_COLOR },
      ],
    },
    xAxis: [
      {
        type: 'category',
        data: categories,
        gridIndex: 0,
        boundaryGap: false,
        axisLine: { lineStyle: { color: AXIS_LINE } },
        axisLabel: {
          color: AXIS_LABEL,
          fontSize: 10,
          hideOverlap: true,
          interval: useCnSlots ? 30 : 'auto',
          formatter: (value: string) => formatMinuteTimeLabel(value),
        },
        axisTick: { show: false },
        splitLine: { show: false },
      },
      {
        type: 'category',
        data: categories,
        gridIndex: 1,
        boundaryGap: false,
        axisLine: { lineStyle: { color: AXIS_LINE } },
        axisLabel: { show: false },
        axisTick: { show: false },
      },
    ],
    yAxis: [
      {
        type: 'value',
        gridIndex: 0,
        min: yMin,
        max: yMax,
        axisLine: { show: false },
        axisLabel: { color: AXIS_LABEL, fontSize: 10 },
        splitLine: { lineStyle: { color: SPLIT_LINE, type: 'dashed' } },
      },
      {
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
      },
    ],
    series: [
      {
        name: '分时',
        type: 'line',
        xAxisIndex: 0,
        yAxisIndex: 0,
        data: priceData,
        showSymbol: sparse,
        symbolSize: 5,
        connectNulls: false,
        lineStyle: { width: 1.4 },
        areaStyle: { opacity: 0.16 },
        markLine: {
          silent: true,
          symbol: 'none',
          label: {
            color: AXIS_LABEL,
            fontSize: 9,
            position: 'insideEndTop',
            formatter: () => `昨收 ${prevClose.toFixed(2)}`,
          },
          lineStyle: { color: '#64748b', type: 'dashed', width: 1 },
          data: [{ yAxis: prevClose }],
        },
      },
      {
        name: '均价',
        type: 'line',
        xAxisIndex: 0,
        yAxisIndex: 0,
        data: avgData,
        showSymbol: false,
        connectNulls: false,
        lineStyle: { width: 1.2, color: AVG_COLOR },
        itemStyle: { color: AVG_COLOR },
      },
      {
        name: '成交量',
        type: 'bar',
        xAxisIndex: 1,
        yAxisIndex: 1,
        data: volumeData,
        barMaxWidth: 4,
      },
    ],
  };
  return option;
}
