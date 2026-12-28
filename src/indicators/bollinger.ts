import type { IIndicator, IndicatorResult, KLine } from '../types';
import {
  lastPointValue,
  normalizeInt,
  normalizePositive,
  resolveIntParam,
  resolvePositiveParam,
  toIndicatorPoints,
} from './utils';

export const DEFAULT_BOLLINGER_PERIOD = 20;
export const DEFAULT_BOLLINGER_MULTIPLIER = 2;

/**
 * 布林带 Bollinger Bands(period, multiplier)
 * - 中轨 = MA(close, period)
 * - 标准差 = 窗口内总体标准差（除以 period）
 * - 上轨 = 中轨 + multiplier * 标准差；下轨 = 中轨 - multiplier * 标准差
 * - 前 period-1 根三条线均为 null
 */
export function calculateBollinger(
  kline: KLine[],
  period: number = DEFAULT_BOLLINGER_PERIOD,
  multiplier: number = DEFAULT_BOLLINGER_MULTIPLIER,
): IndicatorResult {
  const p = normalizeInt(period, DEFAULT_BOLLINGER_PERIOD);
  const k = normalizePositive(multiplier, DEFAULT_BOLLINGER_MULTIPLIER);

  const upper: Array<number | null> = new Array<number | null>(kline.length).fill(null);
  const middle: Array<number | null> = new Array<number | null>(kline.length).fill(null);
  const lower: Array<number | null> = new Array<number | null>(kline.length).fill(null);

  let sum = 0;
  for (let i = 0; i < kline.length; i += 1) {
    sum += kline[i].close;
    if (i >= p) sum -= kline[i - p].close;
    if (i >= p - 1) {
      const mean = sum / p;
      // 以离差平方和计算方差，避免 close^2 量级过大导致精度损失
      let varianceSum = 0;
      for (let j = i - p + 1; j <= i; j += 1) {
        const d = kline[j].close - mean;
        varianceSum += d * d;
      }
      const std = Math.sqrt(varianceSum / p);
      middle[i] = mean;
      upper[i] = mean + k * std;
      lower[i] = mean - k * std;
    }
  }

  const upperPoints = toIndicatorPoints(kline, upper);
  const middlePoints = toIndicatorPoints(kline, middle);
  const lowerPoints = toIndicatorPoints(kline, lower);

  return {
    key: 'BOLL',
    name: `BOLL(${p},${k})`,
    series: {
      upper: upperPoints,
      middle: middlePoints,
      lower: lowerPoints,
    },
    latest: {
      upper: lastPointValue(upperPoints),
      middle: lastPointValue(middlePoints),
      lower: lastPointValue(lowerPoints),
    },
    params: { period: p, multiplier: k },
  };
}

export const bollingerIndicator: IIndicator = {
  key: 'BOLL',
  name: '布林带',
  defaultParams: { period: DEFAULT_BOLLINGER_PERIOD, multiplier: DEFAULT_BOLLINGER_MULTIPLIER },
  calculate(kline, params) {
    return calculateBollinger(
      kline,
      resolveIntParam(params, 'period', DEFAULT_BOLLINGER_PERIOD),
      resolvePositiveParam(params, 'multiplier', DEFAULT_BOLLINGER_MULTIPLIER),
    );
  },
};

