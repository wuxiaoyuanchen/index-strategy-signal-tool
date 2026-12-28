import type { IIndicator, IndicatorResult, KLine } from '../types';
import { lastPointValue, normalizeInt, resolveIntParam, toIndicatorPoints } from './utils';

export const DEFAULT_KDJ_PARAMS = { period: 9, kPeriod: 3, dPeriod: 3 };

/**
 * KDJ(period, kPeriod, dPeriod)
 * - RSV = (close - N日最低) / (N日最高 - N日最低) * 100，N 日内高低相等时取 50
 * - K = ((kPeriod - 1) * prevK + RSV) / kPeriod，prevK 初值 50
 * - D = ((dPeriod - 1) * prevD + K) / dPeriod，prevD 初值 50
 * - J = 3K - 2D
 * - 前 period-1 根三值均为 null；默认 9/3/3 等价于 K = 2/3*prevK + 1/3*RSV
 */
export function calculateKDJ(
  kline: KLine[],
  period: number = DEFAULT_KDJ_PARAMS.period,
  kPeriod: number = DEFAULT_KDJ_PARAMS.kPeriod,
  dPeriod: number = DEFAULT_KDJ_PARAMS.dPeriod,
): IndicatorResult {
  const p = normalizeInt(period, DEFAULT_KDJ_PARAMS.period);
  const kp = normalizeInt(kPeriod, DEFAULT_KDJ_PARAMS.kPeriod);
  const dp = normalizeInt(dPeriod, DEFAULT_KDJ_PARAMS.dPeriod);

  const kValues: Array<number | null> = new Array<number | null>(kline.length).fill(null);
  const dValues: Array<number | null> = new Array<number | null>(kline.length).fill(null);
  const jValues: Array<number | null> = new Array<number | null>(kline.length).fill(null);

  let prevK = 50;
  let prevD = 50;

  for (let i = p - 1; i < kline.length; i += 1) {
    let highest = kline[i].high;
    let lowest = kline[i].low;
    for (let j = i - p + 1; j <= i; j += 1) {
      if (kline[j].high > highest) highest = kline[j].high;
      if (kline[j].low < lowest) lowest = kline[j].low;
    }
    const rsv = highest === lowest ? 50 : ((kline[i].close - lowest) / (highest - lowest)) * 100;
    const k = ((kp - 1) * prevK + rsv) / kp;
    const d = ((dp - 1) * prevD + k) / dp;
    const j = 3 * k - 2 * d;

    kValues[i] = k;
    dValues[i] = d;
    jValues[i] = j;
    prevK = k;
    prevD = d;
  }

  const kPoints = toIndicatorPoints(kline, kValues);
  const dPoints = toIndicatorPoints(kline, dValues);
  const jPoints = toIndicatorPoints(kline, jValues);

  return {
    key: 'KDJ',
    name: `KDJ(${p},${kp},${dp})`,
    series: {
      k: kPoints,
      d: dPoints,
      j: jPoints,
    },
    latest: {
      k: lastPointValue(kPoints),
      d: lastPointValue(dPoints),
      j: lastPointValue(jPoints),
    },
    params: { period: p, kPeriod: kp, dPeriod: dp },
  };
}

export const kdjIndicator: IIndicator = {
  key: 'KDJ',
  name: '随机指标',
  defaultParams: { ...DEFAULT_KDJ_PARAMS },
  calculate(kline, params) {
    return calculateKDJ(
      kline,
      resolveIntParam(params, 'period', DEFAULT_KDJ_PARAMS.period),
      resolveIntParam(params, 'kPeriod', DEFAULT_KDJ_PARAMS.kPeriod),
      resolveIntParam(params, 'dPeriod', DEFAULT_KDJ_PARAMS.dPeriod),
    );
  },
};

